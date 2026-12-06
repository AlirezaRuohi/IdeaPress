FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY public ./public
COPY LICENSE ./LICENSE
ENV HOST=0.0.0.0 PORT=3100 DATA_DIR=/app/data
RUN mkdir /app/data && chown node:node /app/data
USER node
VOLUME /app/data
EXPOSE 3100
CMD ["node", "server/index.js"]
