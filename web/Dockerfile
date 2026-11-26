FROM nginx:stable-alpine
USER root
RUN apk upgrade --no-cache
COPY web/site2/index.html /usr/share/nginx/html/index.html
COPY web/catalog.js /usr/share/nginx/html/catalog.js
COPY web/catalog.css /usr/share/nginx/html/catalog.css
COPY web/otel.js /usr/share/nginx/html/otel.js
COPY web/otel-config.js /usr/share/nginx/html/otel-config.js
COPY deploy/base/nginx-k8s.conf /etc/nginx/conf.d/default.conf
USER nginx
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]