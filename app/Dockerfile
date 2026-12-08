FROM oven/bun as builder
LABEL stage=builder
WORKDIR /app
COPY . .
RUN bun i

RUN bun --bun run build

# Precompress once at build time, served by nginx's gzip_static
RUN find dist -type f -size +1k \
  -regex '.*\.\(html\|js\|css\|json\|svg\|ttf\|glb\|gltf\|bin\)' \
  -exec gzip -9 -k {} +

FROM nginx:1.31.10-alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae as runtime
WORKDIR /app

COPY --from=builder /app/dist /usr/share/nginx/html
COPY --from=builder /app/nginx.conf /etc/nginx/nginx.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]