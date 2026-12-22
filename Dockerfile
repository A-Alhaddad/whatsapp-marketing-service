FROM node:24-alpine
WORKDIR /app
COPY --chown=node:node package.json ./
COPY --chown=node:node src ./src
RUN mkdir /app/data && chown node:node /app/data
USER node
ENV HOST=0.0.0.0 PORT=3190 DATA_DIR=/app/data
EXPOSE 3190
CMD ["node", "src/main.mjs"]
