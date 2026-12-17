FROM node:24-bookworm-slim AS builder
WORKDIR /build
ENV HUSKY=0
COPY . .
RUN npm install --global corepack && corepack enable && pnpm install --frozen-lockfile
RUN pnpm type-check && pnpm test:sb && pnpm exec eslint . && pnpm build
FROM caddy:alpine
EXPOSE 80
WORKDIR /srv
COPY --from=builder /build/dist/. .
COPY LICENSE LICENSE.txt
COPY Caddyfile .
CMD ["caddy", "run"]
