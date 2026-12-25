# From the repository's root: docker build -f apps/portfolio/Dockerfile .
FROM node:24-alpine AS builder
LABEL stage=builder
WORKDIR /repository
RUN corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/portfolio/package.json apps/portfolio/
RUN pnpm install --frozen-lockfile --filter portfolio

COPY apps/portfolio apps/portfolio
# The dogfight's server. Without one the page only offers training
ARG VITE_COMBAT_SERVER=""
RUN VITE_COMBAT_SERVER="$VITE_COMBAT_SERVER" pnpm --filter portfolio build

# Precompress once at build time, served by nginx's gzip_static
RUN find apps/portfolio/dist -type f -size +1k \
  \( -name '*.html' -o -name '*.js' -o -name '*.css' -o -name '*.glb' -o -name '*.exr' -o -name '*.wasm' \) \
  -exec gzip -9 -k {} +

FROM nginx:1.31.10-alpine@sha256:7fc0fb4af7bf006aeb31aea88069976060f8f0a0a86b667126742cc17f4e31ae AS runtime

COPY --from=builder /repository/apps/portfolio/dist /usr/share/nginx/html
COPY apps/portfolio/nginx.conf /etc/nginx/nginx.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
