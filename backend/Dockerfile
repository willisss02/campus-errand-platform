FROM public.ecr.aws/docker/library/node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY backend ./backend
COPY server.js ./

ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
