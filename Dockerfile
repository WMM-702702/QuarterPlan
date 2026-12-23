FROM node:24-bookworm-slim AS ui
WORKDIR /build
RUN npm install --global pnpm@11.25.0
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm run build

FROM python:3.12-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 PORT=8000
COPY requirements.txt .
RUN pip install --no-cache-dir --only-binary=:all: -r requirements.txt
COPY quarterplan/ ./quarterplan/
COPY experiments/paired.csv experiments/holdout.csv experiments/formulation.csv experiments/sensitivity.csv experiments/numerical-pilot.csv experiments/lookahead.csv ./experiments/
COPY experiments/witnesses/ ./experiments/witnesses/
COPY experiments/integer-checks.csv experiments/stock.csv ./experiments/
COPY --from=ui /build/dist/ ./web/dist/
COPY LICENSE .
USER 10001:10001
EXPOSE 8000
CMD ["sh", "-c", "exec python -m uvicorn quarterplan.api:app --host 0.0.0.0 --port $PORT --no-access-log"]
