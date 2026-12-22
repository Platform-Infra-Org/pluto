# Pin the base image to your scanned internal Artifactory digest before deployment.
# Generate package-lock.json in a trusted build environment first (npm install --package-lock-only).
FROM node:22-alpine AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM node:22-alpine
ARG MCP_VERSION
ENV MCP_VERSION=${MCP_VERSION}
ENV NODE_ENV=production MCP_DEPLOYMENT_MODE=production HOST=0.0.0.0 PORT=3443
WORKDIR /app
COPY --from=dependencies --chown=node:node /app/node_modules ./node_modules
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
USER node
EXPOSE 3443
CMD ["node", "src/http.mjs"]
