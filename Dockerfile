FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
ENV NODE_ENV=production PORT=3000 DB_PATH=/app/data/cobraya.db
VOLUME ["/app/data"]
EXPOSE 3000
CMD ["node", "--no-warnings", "src/server.js"]
