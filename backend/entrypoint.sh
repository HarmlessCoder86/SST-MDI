#!/bin/bash
set -e

export PYTHONPATH=/app

echo "Running database migrations..."
alembic upgrade head

echo "Running seed data..."
python seed.py

echo "Starting server..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
