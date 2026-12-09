// The made-up repositories of Learn's tests (SEAM-LEARN-1, slice 2): a small API (Python, with a little PHP) and
// a small web app (JavaScript and TypeScript), each with tests, migrations, a workflow and the names of
// settings, and a writer of the archive that the made-up host serves (a gzip tar, as the real host makes it:
// a global header, one top folder, a long path in a pax header, a link, a folder). Nothing here is real.
//
// Four canary strings sit in code and in settings, and learn.test.js searches the whole database for
// them after every step of a learn: a value in a function body, a string literal that is no name, a setting's value,
// and a value in each place where the reader takes the text of an expression (a handler, a router, a job's name).
// The writer of the archive is in tarball.mjs.

import { WORKFLOWS } from "./madeuphost.mjs";

export const LONG_PATH = `src/${"deep/".repeat(24)}module.js`; // 133 bytes: the archive splits it into `prefix` and `name`
export const PAX_PATH = `src/${"deeper/".repeat(40)}module.js`; // 291 bytes: the archive keeps it in a pax header

export const CANARY = Object.freeze({ body: "CANARY_BODY_VALUE_7731", literal: "CANARY_LITERAL_VALUE_7731", setting: "CANARY_SETTING_VALUE_7731", position: "CANARY_POSITION_VALUE_7731" });

export const API_FILES = Object.freeze({
  "app/__init__.py": "",
  "app/main.py": `import os
from fastapi import FastAPI
from app.routes import orders, health
import stripe
import yaml

app = FastAPI()
app.include_router(orders.router, prefix="/api")
app.include_router(health.router)

STRIPE_KEY = os.environ["STRIPE_KEY"]
DATABASE_URL = os.getenv("DATABASE_URL")
`,
  "app/routes/__init__.py": "",
  "app/routes/health.py": `from fastapi import APIRouter

router = APIRouter()


@router.get("/health")
def health():
    return {"ok": True}
`,
  "app/routes/orders.py": `from fastapi import APIRouter
from app.models import Order
from app.services.pricing import total_for
import boto3

router = APIRouter(prefix="/orders")


@router.post("/")
def create_order(payload):
    order = Order(total=total_for(payload))
    note = "${CANARY.literal}"
    return order


@router.get("/{order_id}")
def get_order(order_id):
    return Order.get(order_id)
`,
  "app/models.py": `from sqlalchemy import Column, Integer, String
from sqlalchemy.orm import declarative_base

Base = declarative_base()


class Order(Base):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True)
    total = Column(Integer)
    customer = Column(String)
`,
  "app/services/__init__.py": "",
  "app/services/pricing.py": `import requests


def total_for(payload):
    secret = "${CANARY.body}"
    requests.post("https://payments.example.com/v1/charge?token=" + secret, json=payload)
    return sum(item["price"] for item in payload["items"])
`,
  "app/jobs.py": `import os
from celery import shared_task


@shared_task
def send_receipts():
    host = os.environ.get("SMTP_HOST")
    return host
`,
  "shop/urls.py": `from django.urls import path

urlpatterns = [path("c/", make(key="${CANARY.position}").as_view())]
`,
  "app/canary_routes.py": `app.include_router(make(key="${CANARY.position}").router, prefix="/c")
`,
  "app/Console/Kernel.php": `<?php
class Kernel
{
    public function schedule($schedule)
    {
        $schedule->job(new Thing("${CANARY.position}"))->daily();
    }
}
`,
  "routes/closure.php": `<?php
Route::get('/closure', function () { return "${CANARY.position}"; });
Route::post('/array', [OrderController::class, 'store', fn () => "${CANARY.position}"]);
`,
  "app/broken.py": "def broken(:\n    return\n",
  "migrations/versions/0001_create_orders.py": `from alembic import op
import sqlalchemy as sa


def upgrade():
    op.create_table(
        "orders",
        sa.Column("id", sa.Integer, primary_key=True),
        sa.Column("total", sa.Integer),
        sa.Column("customer", sa.String),
    )
`,
  "tests/test_orders.py": `from app.routes.orders import create_order


def test_create_order():
    assert create_order({"items": []}) is not None
`,
  "legacy/routes.php": `<?php
use App\\Models\\Invoice;

Route::get('/legacy/invoices', [InvoiceController::class, 'index']);
$mail = env('MAIL_FROM');
`,
  "app/Models/Invoice.php": `<?php
namespace App\\Models;

class Invoice extends Model
{
    protected $table = 'invoices';

    public function total()
    {
        return 1;
    }
}
`,
  "database/migrations/2026_01_01_create_invoices.php": `<?php
use Illuminate\\Support\\Facades\\Schema;

return new class {
    public function up()
    {
        Schema::create('invoices', function ($table) {
            $table->id();
            $table->string('number');
        });
    }
};
`,
  "requirements.txt": "fastapi==0.1.0\nstripe==1.0.0\nboto3==1.0.0\nrequests==2.0.0\npyyaml==5.1\n",
  Dockerfile: "FROM python:3.9-slim\nENV APP_MODE=production\nEXPOSE 8000\nCMD [\"uvicorn\", \"app.main:app\"]\n",
  "docker-compose.yml": "services:\n  api:\n    build: .\n    ports:\n      - \"8000:8000\"\n    environment:\n      - DATABASE_URL=postgres://user:" + CANARY.setting + "@db/shop\n  db:\n    image: postgres:16\n",
  ".env.example": `STRIPE_KEY=${CANARY.setting}\nDATABASE_URL=postgres://user:${CANARY.setting}@db/shop\nSMTP_HOST=mail.example.com\n`,
  [`${WORKFLOWS}deploy.yml`]: "name: Deploy\non:\n  push:\n    branches: [main]\njobs:\n  test:\n    runs-on: ubuntu-24.04\n    steps:\n      - uses: actions/checkout@v4\n  deploy:\n    runs-on: ubuntu-24.04\n    environment: production\n    steps:\n      - run: echo ship ${{ secrets.AWS_ROLE }}\n",
  // what is skipped
  "logo.png": Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0]),
  "vendor/lib.php": "<?php function vendored() {}\n",
  "node_modules/x/index.js": "export const vendored = 1;\n",
  "package-lock.json": "{\"lockfileVersion\": 3}\n",
  "composer.lock": "{}\n",
});

export const WEB_FILES = Object.freeze({
  "package.json": JSON.stringify({ name: "shop-web", scripts: { build: "vite build", test: "node --test" }, dependencies: { react: "18.0.0", axios: "1.0.0", lodash: "4.17.11", "left-pad": "1.0.0" } }),
  "src/server.js": `import express from "express";
import { createOrder } from "./api/client.js";

const app = express();
app.get("/health", (req, res) => res.send("ok"));
app.post("/checkout", async (req, res) => {
  const order = await createOrder(req.body);
  res.json(order);
});
export default app;
export const port = process.env.PORT;
`,
  "src/api/client.ts": `import axios from "axios";

export async function createOrder(body: unknown) {
  const answer = await fetch(\`\${process.env.API_URL}/api/orders/\`, { method: "POST", body: JSON.stringify(body) });
  return answer.json();
}

export function getOrder(id: string) {
  return axios.get("/api/orders/" + id);
}
`,
  "src/components/Cart.tsx": `import React from "react";
import { createOrder } from "../api/client";
import _ from "lodash";

export function Cart() {
  const total = _.sum([1, 2]);
  return <button onClick={() => createOrder({ total })}>Pay</button>;
}
`,
  "src/canary.js": `make({ k: "${CANARY.position}" }).get("/x", a, b);
cron.schedule("${CANARY.position}", job);
`,
  "src/jobs/nightly.js": `import cron from "node-cron";
import { createOrder } from "../api/client.js";

cron.schedule("0 3 * * *", () => createOrder({}));
`,
  "app/api/orders/route.ts": "export async function GET() {\n  return new Response(\"[]\");\n}\n\nexport async function POST() {\n  return new Response(\"{}\");\n}\n",
  "tests/cart.test.js": `import { createOrder } from "../src/api/client.js";

test("creates", () => {
  expect(createOrder).toBeDefined();
});
`,
  "migrations/20260101_create_carts.js": "exports.up = (knex) => knex.schema.createTable(\"carts\", (t) => {\n  t.increments(\"id\");\n  t.string(\"owner\");\n});\n",
  ".env.example": `API_URL=https://api.example.com\nPORT=3000\n`,
  [`${WORKFLOWS}ci.yml`]: "name: CI\non: [push]\njobs:\n  build:\n    runs-on: ubuntu-24.04\n    steps:\n      - run: npm test\n",
  [PAX_PATH]: "export const deeper = 1;\n",
  [LONG_PATH]: "export const deep = 1;\n",
  "src/broken.ts": "export const = ;\nfunction (",
});
