import amqp from 'amqplib';
import { MongoClient } from 'mongodb';
import mysql from 'mysql2/promise';
import { createClient } from 'redis';
import { context, propagation, trace, SpanStatusCode } from '@opentelemetry/api';

const required = (key) => {
  const value = process.env[key];
  if (!value) throw new Error(`Missing environment variable: ${key}`);
  return value;
};

const EXCHANGE = 'store.events';
const RETRY_EXCHANGE = 'store.retry';
const MAX_RETRIES = Number(process.env.QUEUE_MAX_RETRIES || 3);
const RETRY_TTL_MS = Number(process.env.QUEUE_RETRY_TTL_MS || 5000);
const tracer = trace.getTracer('store-worker');
const mongo = new MongoClient(required('MONGO_URL'));
const maria = mysql.createPool({
  host: required('DB_HOST'),
  port: Number(process.env.DB_PORT || 3306),
  database: required('DB_NAME'),
  user: required('DB_USER'),
  password: required('DB_PASSWORD'),
  connectionLimit: Number(process.env.DB_POOL_LIMIT || 5),
});
const redisPasswordEnabled = process.env.REDIS_PASSWORD_ENABLED !== 'false';
const redisPassword = redisPasswordEnabled ? process.env.REDIS_PASSWORD : undefined;
const redis = createClient({
  socket: { host: required('REDIS_HOST'), port: Number(process.env.REDIS_PORT || 6379) },
  ...(redisPassword ? { password: redisPassword } : {}),
});
redis.on('error', (error) => console.error('Worker Redis error', error));

async function publishRetryOrDeadLetter(channel, message, error) {
  const retries = Number(message.properties.headers?.['x-retry-count'] || 0);
  const deadLetter = retries >= MAX_RETRIES;
  const routingKey = deadLetter ? 'reviews.dlq' : 'reviews.retry';
  const exchange = deadLetter ? '' : RETRY_EXCHANGE;
  const headers = { ...(message.properties.headers || {}), 'x-retry-count': retries + 1, 'x-last-error': String(error.message).slice(0, 300) };
  const sent = channel.publish(exchange, routingKey, message.content, {
    persistent: true,
    contentType: message.properties.contentType || 'application/json',
    messageId: message.properties.messageId,
    headers,
  });
  if (!sent) throw new Error('RabbitMQ publish buffer is full while scheduling retry/DLQ');
  await channel.waitForConfirms();
  channel.ack(message);
  console.error(deadLetter ? 'Message sent to DLQ' : `Message scheduled for retry ${retries + 1}`, error);
}

async function handleReview(channel, message, reviews) {
  const event = JSON.parse(message.content.toString('utf8'));
  if (event.schemaVersion !== 1 || !event.idempotencyKey || !event.review) {
    throw new Error('Invalid reviews.created message schema');
  }
  await reviews.updateOne(
    { idempotencyKey: event.idempotencyKey },
    { $setOnInsert: { ...event.review, idempotencyKey: event.idempotencyKey } },
    { upsert: true },
  );
  channel.ack(message);
}

async function handleCatalogChanged(message) {
  const event = JSON.parse(message.content.toString('utf8'));
  if (event.schemaVersion !== 1 || !event.sku) throw new Error('Invalid catalog.changed schema');
  // This demo currently has one catalog list key. Delete only that application-owned key.
  await redis.del('store:products:cheapest');
}

async function handleCatalogRefresh(message) {
  const event = JSON.parse(message.content.toString('utf8'));
  if (event.schemaVersion !== 1 || event.cacheKey !== 'store:products:cheapest') {
    throw new Error('Invalid catalog.refresh schema or unsupported cache key');
  }
  const [rows] = await maria.execute(
    'SELECT id, sku, name, description, price FROM products ORDER BY price ASC, id ASC LIMIT 10',
  );
  await redis.set(event.cacheKey, JSON.stringify(rows), { EX: Number(process.env.CACHE_TTL_SECONDS || 60) });
}

async function consumeWithHandling(channel, queue, handler) {
  await channel.consume(queue, async (message) => {
    if (!message) return;
    const extracted = propagation.extract(context.active(), message.properties.headers || {});
    await context.with(extracted, () => tracer.startActiveSpan(`consume ${queue}`, async (span) => {
      try {
        await handler(message);
        span.setStatus({ code: 1 });
      } catch (error) {
        span.recordException(error);
        span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
        if (queue === 'reviews.created') await publishRetryOrDeadLetter(channel, message, error);
        else {
          // Cache events are safe to retry; retain the message for operator inspection if publish fails.
          channel.nack(message, false, true);
          console.error(`Failed ${queue}; message requeued`, error);
        }
      } finally {
        span.end();
      }
    }));
  }, { noAck: false });
}

async function main() {
  await Promise.all([mongo.connect(), redis.connect()]);
  const reviews = mongo.db(required('MONGO_DB')).collection('product_reviews');
  await reviews.createIndex({ idempotencyKey: 1 }, { unique: true, sparse: true });
  const connection = await amqp.connect(required('AMQP_URL'));
  connection.on('error', (error) => console.error('RabbitMQ connection error', error));
  const channel = await connection.createConfirmChannel();
  await channel.prefetch(Number(process.env.WORKER_PREFETCH || 10));
  await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
  await channel.assertExchange(RETRY_EXCHANGE, 'direct', { durable: true });
  await channel.assertQueue('reviews.dlq', { durable: true });
  await channel.assertQueue('reviews.retry', {
    durable: true,
    arguments: {
      'x-message-ttl': RETRY_TTL_MS,
      'x-dead-letter-exchange': EXCHANGE,
      'x-dead-letter-routing-key': 'reviews.created',
    },
  });
  await channel.bindQueue('reviews.retry', RETRY_EXCHANGE, 'reviews.retry');
  await channel.assertQueue('reviews.created', {
    durable: true,
    arguments: {
      'x-dead-letter-exchange': RETRY_EXCHANGE,
      'x-dead-letter-routing-key': 'reviews.retry',
    },
  });
  await channel.bindQueue('reviews.created', EXCHANGE, 'reviews.created');
  await channel.assertQueue('catalog.changed', { durable: true });
  await channel.bindQueue('catalog.changed', EXCHANGE, 'catalog.changed');
  await channel.assertQueue('catalog.refresh', { durable: true });
  await channel.bindQueue('catalog.refresh', EXCHANGE, 'catalog.refresh');

  await consumeWithHandling(channel, 'reviews.created', (message) => handleReview(channel, message, reviews));
  await consumeWithHandling(channel, 'catalog.changed', handleCatalogChanged);
  await consumeWithHandling(channel, 'catalog.refresh', handleCatalogRefresh);
  console.log('Worker consuming reviews.created, catalog.changed, catalog.refresh');

  const shutdown = async () => {
    await Promise.allSettled([channel.close(), connection.close(), maria.end(), redis.quit(), mongo.close()]);
    process.exit(0);
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
}

main().catch((error) => {
  console.error('Worker startup failed', error);
  process.exitCode = 1;
});
