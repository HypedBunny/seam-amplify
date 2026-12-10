// Makes edge/src/demo-model.js: the model of the demo system (SEAM_DEMO=1 with SEAM_LEARN=1), the second repository of the made-up bakery
// and a confirmed model of both. The two repositories are small made-up files, read by Seam's own parser into condensed graphs, so that the
// graphs have the shape of real ones. The model itself (what the system is for, its parts, its flows, its questions) is written BY HAND
// below, against the ids of those graphs. edge/tests/demo-model.test.js checks it with the validator that checks Nova's answers.
//
//     node edge/tests/make-demo-model.mjs        (then check the diff of edge/src/demo-model.js)

import { writeFileSync } from "node:fs";
import { linkGraphs } from "../src/link.js";
import { buildPrompt, validate } from "../src/understand.js";
import { graphOf } from "./graphs.mjs";

export const ORDERS = {
  "README.md": "# Bakery orders\n\nThe order system of a small bakery. Customers order bread and cakes; the bakers see what to bake.\n",
  "requirements.txt": "fastapi==0.110.0\nrequests==2.31.0\nstripe==8.0.0\nsendgrid==6.11.0\nboto3==1.34.0\nsentry-sdk==1.40.0\n",
  "app/__init__.py": "",
  "app/main.py": "import os\nfrom fastapi import FastAPI\nfrom app.routes import orders, menu\n\napp = FastAPI()\napp.include_router(orders.router, prefix=\"/api\")\napp.include_router(menu.router, prefix=\"/api\")\nDATABASE_URL = os.environ[\"DATABASE_URL\"]\nPAYMENTS_KEY = os.environ[\"PAYMENTS_KEY\"]\n",
  "app/routes/__init__.py": "",
  "app/routes/menu.py": `from fastapi import APIRouter
from app.models import Product

router = APIRouter(prefix="/menu")


@router.get("/")
def list_menu():
    return Product.all()
`,
  "app/routes/orders.py": `from fastapi import APIRouter
from app.models import Order
from app.services.baking import schedule_bake

router = APIRouter(prefix="/orders")


@router.post("/")
def place_order(payload):
    order = Order.create(payload)
    schedule_bake(order)
    return order


@router.get("/{order_id}")
def show_order(order_id):
    return Order.get(order_id)
`,
  "app/models.py": "from sqlalchemy import Column, Integer, String\nfrom sqlalchemy.orm import declarative_base\n\nBase = declarative_base()\n\n\nclass Order(Base):\n    __tablename__ = \"orders\"\n    id = Column(Integer, primary_key=True)\n    customer = Column(String)\n    pickup = Column(String)\n\n\nclass Product(Base):\n    __tablename__ = \"products\"\n    id = Column(Integer, primary_key=True)\n    name = Column(String)\n",
  "app/services/__init__.py": "",
  "app/services/baking.py": "import requests\n\n\ndef schedule_bake(order):\n    requests.post(\"https://kitchen.example.com/v1/bake\", json={\"order\": order.id})\n",
  "app/services/payments.py": "import os\nimport stripe\nfrom app.models import Order\n\nstripe.api_key = os.environ[\"PAYMENTS_KEY\"]\n\n\ndef charge(order: Order):\n    return stripe.PaymentIntent.create(amount=order.total, currency=\"zar\")\n",
  "app/services/notify.py": "import sendgrid\nfrom app.models import Order\n\n\ndef tell_customer(order: Order):\n    return sendgrid.SendGridAPIClient().send(order.email)\n",
  "app/services/photos.py": "import boto3\n\n\ndef keep_photo(name, data):\n    boto3.client(\"s3\").put_object(Bucket=\"bakery-photos\", Key=name, Body=data)\n",
  "app/services/watch.py": "import sentry_sdk\n\n\ndef watch():\n    sentry_sdk.init()\n",
  "migrations/0001_orders.sql": "CREATE TABLE orders (id integer, customer text, pickup text);\nCREATE TABLE products (id integer, name text);\n",
  "tests/test_orders.py": "from app.routes.orders import place_order\n\n\ndef test_place_order():\n    assert place_order is not None\n",
};

export const SITE = {
  "README.md": "# Bakery site\n\nThe web site of the bakery: the menu and the order form.\n",
  "package.json": JSON.stringify({ name: "bakery-site", scripts: { build: "vite build" }, dependencies: { react: "18.2.0" } }),
  "server/index.js": "import express from \"express\";\nconst app = express();\napp.get(\"/health\", (req, res) => res.send(\"ok\"));\nexport default app;\n",
  "src/api.ts": "export async function menu() {\n  return fetch(`${process.env.API_URL}/api/menu/`);\n}\n\nexport async function order(body: unknown) {\n  return fetch(`${process.env.API_URL}/api/orders/`, { method: \"POST\", body: JSON.stringify(body) });\n}\n",
  "src/OrderForm.tsx": "import React from \"react\";\nimport { order } from \"./api\";\n\nexport function OrderForm() {\n  return <button onClick={() => order({})}>Order</button>;\n}\n",
  "src/Menu.tsx": "import React from \"react\";\nimport { menu } from \"./api\";\n\nexport function Menu() {\n  return <ul>{menu.length}</ul>;\n}\n",
  "src/signin.ts": "export function signIn() {\n  return fetch(\"https://accounts.google.com/o/oauth2/v2/auth\");\n}\n",
  ".env.example": "API_URL=\n",
};

export const REPOSITORIES = [
  { repository: "mila-bakes/bakery-orders", branch: "main", files: ORDERS },
  { repository: "mila-bakes/bakery-site", branch: "main", files: SITE },
];

export async function made() {
  const graphs = [];
  for (const one of REPOSITORIES) graphs.push({ repository: one.repository, graph: await graphOf(one.repository, one.files) });
  const found = linkGraphs(graphs.map((one) => one.graph));
  const ids = new Map(graphs.flatMap((one) => one.graph.nodes.map((node) => [`${one.graph.graph.repo}|${node.label}`, node.id])));
  const id = (repo, label) => {
    if (!ids.has(`${repo}|${label}`)) throw new Error(`no node ${label} in ${repo}`);
    return ids.get(`${repo}|${label}`);
  };
  // The model, by hand: plain words for a person who is not technical, each statement with the names in the graphs that support it.
  const answer = {
    purpose: "Bakery orders lets the customers of a small bakery choose bread and cakes on a web site and order them for pick-up, and lets the bakers see what to bake.",
    parts: [
      { id: id("bakery-orders", "app/routes"), name: "The order desk", job: "Takes an order from the web site, shows the menu and an order that was placed, and tells the kitchen's own system to bake it.", sources: [id("bakery-orders", "app/routes"), id("bakery-orders", "POST /api/orders/"), id("bakery-orders", "GET /api/menu/"), id("bakery-orders", "POST kitchen.example.com/v1/bake")] },
      { id: id("bakery-orders", "app"), name: "The order book", job: "Starts the order system when it starts. Seam sees no tool and no other part that it uses.", sources: [id("bakery-orders", "app")] },
      { id: id("bakery-orders", "app/services"), name: "The back office", job: "Keeps the orders and the products of the bakery in its database, takes the card payment for an order, e-mails the customer, keeps the photos of the cakes and reports its own errors.", sources: [id("bakery-orders", "app/services"), id("bakery-orders", "orders"), id("bakery-orders", "products"), id("bakery-orders", "Stripe"), id("bakery-orders", "SendGrid"), id("bakery-orders", "AWS"), id("bakery-orders", "Sentry")] },
      { id: id("bakery-site", "src"), name: "The shop window", job: "The pages that customers see: the menu and the order form. They ask the order desk for the menu and send each order to it.", sources: [id("bakery-site", "src"), id("bakery-site", "GET /api/menu/"), id("bakery-site", "POST /api/orders/")] },
      { id: id("bakery-site", "server"), name: "The site's own server", job: "Serves the web site and answers a check that it is alive.", sources: [id("bakery-site", "server"), id("bakery-site", "GET /health")] },
    ],
    flows: [
      { name: "A customer orders", steps: ["The customer fills in the order form on the web site.", "The site sends the order to the order desk.", "The order desk hands the order to the back office, which writes it in the database.", "The back office takes the card payment and e-mails the customer.", "The order desk tells the kitchen's own system to bake it."], sources: [id("bakery-site", "POST /api/orders/"), id("bakery-orders", "POST /api/orders/"), id("bakery-orders", "orders"), id("bakery-orders", "Stripe"), id("bakery-orders", "SendGrid"), id("bakery-orders", "POST kitchen.example.com/v1/bake")] },
      { name: "A customer reads the menu", steps: ["The web site asks the order desk for the menu.", "The order desk answers from the products that the back office keeps."], sources: [id("bakery-site", "GET /api/menu/"), id("bakery-orders", "GET /api/menu/"), id("bakery-orders", "products")] },
      { name: "A photo of a cake is kept", steps: ["The back office receives the photo of a cake.", "It keeps the photo in a storage space of AWS."], sources: [id("bakery-orders", "app/services"), id("bakery-orders", "AWS")] },
    ],
    questions: ["The kitchen's own system is at kitchen.example.com, a service that Seam does not know. What is it?"],
  };
  const built = buildPrompt(graphs);
  const kept = validate(JSON.stringify(answer), built);
  if (kept.dropped !== 0 || kept.parts.length !== answer.parts.length || kept.flows.length !== answer.flows.length) throw new Error("the hand-written model has a statement that the graphs do not support");
  const counts = (graph) => ({ entries: 0, eligible: 0, parsed: graph.graph.counts.files, broken: 0, failed: 0, parts: graph.nodes.filter((node) => node.kind === "part").length });
  return { repositories: REPOSITORIES.map((one, at) => ({ repository: one.repository, branch: one.branch, graph: graphs[at].graph, counts: counts(graphs[at].graph) })), meta: { links: found.links, services: found.services, settings: found.settings, questions: found.questions }, answer };
}

if (process.argv[1]?.endsWith("make-demo-model.mjs")) {
  const model = await made();
  const out = `// The demo system's model (SEAM_DEMO=1 with SEAM_LEARN=1, edge/src/demo.js): a second repository of the made-up bakery and a confirmed
// model of both, written by hand (edge/tests/make-demo-model.mjs) against condensed graphs that Seam's own parser made from small made-up
// files. Do not edit: make it again. edge/tests/demo-model.test.js checks the model with the validator that checks Nova's answers.

export const DEMO_MODEL = ${JSON.stringify(model, null, 1)};
`;
  writeFileSync(new URL("../src/demo-model.js", import.meta.url), out);
  console.log(`demo-model.js: ${model.repositories.length} repositories, ${model.answer.parts.length} parts, ${model.answer.flows.length} flows, ${model.meta.links.length} links`);
  process.exit(0);
}
