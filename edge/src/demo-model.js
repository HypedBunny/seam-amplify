// The demo system's model (SEAM_DEMO=1 with SEAM_LEARN=1, edge/src/demo.js): a second repository of the made-up bakery and a confirmed
// model of both, written by hand (edge/tests/make-demo-model.mjs) against condensed graphs that Seam's own parser made from small made-up
// files. Do not edit: make it again. edge/tests/demo-model.test.js checks the model with the validator that checks Nova's answers.

export const DEMO_MODEL = {
 "repositories": [
  {
   "repository": "mila-bakes/bakery-orders",
   "branch": "main",
   "graph": {
    "directed": false,
    "multigraph": false,
    "graph": {
     "repo": "bakery-orders",
     "repository": "mila-bakes/bakery-orders",
     "sha": "abc1234",
     "version": 1,
     "condensed": true,
     "counts": {
      "nodes": 48,
      "links": 52,
      "files": 13,
      "tests": 1,
      "routes": 3,
      "tables": 2,
      "settings": 2,
      "services": 6,
      "findings": 0
     },
     "trimmed": false
    },
    "nodes": [
     {
      "id": "bakery_orders_part_app_services",
      "label": "app/services",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "structure",
      "kind": "part",
      "file_count": 6,
      "test_count": 0,
      "files": [
       "app/models.py",
       "app/services/__init__.py",
       "app/services/notify.py",
       "app/services/payments.py",
       "app/services/photos.py",
       "app/services/watch.py"
      ],
      "defs": [
       {
        "id": "bakery_orders_app_models_order",
        "label": "Order",
        "file": "app/models.py",
        "line": 7,
        "kind": "class"
       },
       {
        "id": "bakery_orders_app_models_product",
        "label": "Product",
        "file": "app/models.py",
        "line": 14,
        "kind": "class"
       },
       {
        "id": "bakery_orders_app_services_notify_tell_customer",
        "label": "tell_customer",
        "file": "app/services/notify.py",
        "line": 5,
        "kind": "function"
       },
       {
        "id": "bakery_orders_app_services_payments_charge",
        "label": "charge",
        "file": "app/services/payments.py",
        "line": 8,
        "kind": "function"
       },
       {
        "id": "bakery_orders_app_services_photos_keep_photo",
        "label": "keep_photo",
        "file": "app/services/photos.py",
        "line": 4,
        "kind": "function"
       },
       {
        "id": "bakery_orders_app_services_watch_watch",
        "label": "watch",
        "file": "app/services/watch.py",
        "line": 4,
        "kind": "function"
       }
      ]
     },
     {
      "id": "bakery_orders_part_app_routes",
      "label": "app/routes",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "structure",
      "kind": "part",
      "file_count": 5,
      "test_count": 1,
      "files": [
       "app/main.py",
       "app/routes/__init__.py",
       "app/routes/menu.py",
       "app/routes/orders.py",
       "app/services/baking.py"
      ],
      "defs": [
       {
        "id": "bakery_orders_app_routes_orders_place_order",
        "label": "place_order",
        "file": "app/routes/orders.py",
        "line": 9,
        "kind": "function"
       },
       {
        "id": "bakery_orders_app_services_baking_schedule_bake",
        "label": "schedule_bake",
        "file": "app/services/baking.py",
        "line": 4,
        "kind": "function"
       },
       {
        "id": "bakery_orders_app_routes_menu_list_menu",
        "label": "list_menu",
        "file": "app/routes/menu.py",
        "line": 8,
        "kind": "function"
       },
       {
        "id": "bakery_orders_app_routes_orders_show_order",
        "label": "show_order",
        "file": "app/routes/orders.py",
        "line": 16,
        "kind": "function"
       }
      ]
     },
     {
      "id": "bakery_orders_part_app",
      "label": "app",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "structure",
      "kind": "part",
      "file_count": 1,
      "test_count": 0,
      "files": [
       "app/__init__.py"
      ],
      "defs": []
     },
     {
      "id": "bakery_orders_service_sql_database",
      "label": "SQL database",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_orders_service_stripe",
      "label": "Stripe",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_orders_service_sendgrid",
      "label": "SendGrid",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_orders_service_aws",
      "label": "AWS",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_orders_service_sentry",
      "label": "Sentry",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_orders_route_get_api_menu",
      "label": "GET /api/menu/",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "entry",
      "kind": "route",
      "method": "GET",
      "path": "/api/menu/"
     },
     {
      "id": "bakery_orders_route_post_api_orders",
      "label": "POST /api/orders/",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "entry",
      "kind": "route",
      "method": "POST",
      "path": "/api/orders/"
     },
     {
      "id": "bakery_orders_route_get_api_orders",
      "label": "GET /api/orders/{}",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "entry",
      "kind": "route",
      "method": "GET",
      "path": "/api/orders/{}"
     },
     {
      "id": "bakery_orders_table_orders",
      "label": "orders",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "data",
      "kind": "table",
      "fields": [
       "id",
       "customer",
       "pickup"
      ],
      "migrated": true
     },
     {
      "id": "bakery_orders_table_products",
      "label": "products",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "data",
      "kind": "table",
      "fields": [
       "id",
       "name"
      ],
      "migrated": true
     },
     {
      "id": "bakery_orders_file_migrations_0001_orders_sql",
      "label": "0001_orders.sql",
      "file_type": "document",
      "source_file": "migrations/0001_orders.sql",
      "source_location": "L1",
      "repo": "bakery-orders",
      "layer": "runs",
      "kind": "migration"
     },
     {
      "id": "bakery_orders_setting_database_url",
      "label": "DATABASE_URL",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "setting"
     },
     {
      "id": "bakery_orders_setting_payments_key",
      "label": "PAYMENTS_KEY",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "setting"
     },
     {
      "id": "bakery_orders_url_post_kitchen_example_com_v1_bake",
      "label": "POST kitchen.example.com/v1/bake",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "url",
      "method": "POST",
      "host": "kitchen.example.com",
      "path": "/v1/bake"
     },
     {
      "id": "bakery_orders_host_kitchen_example_com",
      "label": "kitchen.example.com",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-orders",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_orders_file_readme_md",
      "label": "README.md",
      "file_type": "document",
      "source_file": "README.md",
      "source_location": "L1",
      "repo": "bakery-orders",
      "layer": "runs",
      "kind": "readme",
      "text": "# Bakery orders\n\nThe order system of a small bakery. Customers order bread and cakes; the bakers see what to bake."
     },
     {
      "id": "bakery_orders_file_requirements_txt",
      "label": "requirements.txt",
      "file_type": "document",
      "source_file": "requirements.txt",
      "source_location": "L1",
      "repo": "bakery-orders",
      "layer": "runs",
      "kind": "manifest",
      "package": "",
      "dependencies": [
       "fastapi",
       "requests",
       "stripe",
       "sendgrid",
       "boto3",
       "sentry-sdk"
      ]
     }
    ],
    "links": [
     {
      "source": "bakery_orders_file_migrations_0001_orders_sql",
      "target": "bakery_orders_table_orders",
      "relation": "defines",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "data"
     },
     {
      "source": "bakery_orders_file_migrations_0001_orders_sql",
      "target": "bakery_orders_table_products",
      "relation": "defines",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "data"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_host_kitchen_example_com",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_part_app_services",
      "relation": "depends_on",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 2,
      "layer": "structure"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_route_get_api_menu",
      "relation": "serves",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "entry"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_route_get_api_orders",
      "relation": "serves",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "entry"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_route_post_api_orders",
      "relation": "serves",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "entry"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_setting_database_url",
      "relation": "reads_setting",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_setting_payments_key",
      "relation": "reads_setting",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_table_orders",
      "relation": "uses_table",
      "confidence": "INFERRED",
      "confidence_score": 0.8,
      "weight": 1,
      "layer": "data"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_table_products",
      "relation": "uses_table",
      "confidence": "INFERRED",
      "confidence_score": 0.8,
      "weight": 1,
      "layer": "data"
     },
     {
      "source": "bakery_orders_part_app_routes",
      "target": "bakery_orders_url_post_kitchen_example_com_v1_bake",
      "relation": "calls_url",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_service_aws",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_service_sendgrid",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_service_sentry",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_service_sql_database",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_service_stripe",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_setting_payments_key",
      "relation": "reads_setting",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_table_orders",
      "relation": "maps_to",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "data"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_table_orders",
      "relation": "uses_table",
      "confidence": "INFERRED",
      "confidence_score": 0.8,
      "weight": 2,
      "layer": "data"
     },
     {
      "source": "bakery_orders_part_app_services",
      "target": "bakery_orders_table_products",
      "relation": "maps_to",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "data"
     }
    ]
   },
   "counts": {
    "entries": 0,
    "eligible": 0,
    "parsed": 13,
    "broken": 0,
    "failed": 0,
    "parts": 3
   }
  },
  {
   "repository": "mila-bakes/bakery-site",
   "branch": "main",
   "graph": {
    "directed": false,
    "multigraph": false,
    "graph": {
     "repo": "bakery-site",
     "repository": "mila-bakes/bakery-site",
     "sha": "abc1234",
     "version": 1,
     "condensed": true,
     "counts": {
      "nodes": 22,
      "links": 19,
      "files": 5,
      "tests": 0,
      "routes": 1,
      "tables": 0,
      "settings": 1,
      "services": 1,
      "findings": 0
     },
     "trimmed": false
    },
    "nodes": [
     {
      "id": "bakery_site_part_src",
      "label": "src",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "structure",
      "kind": "part",
      "file_count": 4,
      "test_count": 0,
      "files": [
       "src/Menu.tsx",
       "src/OrderForm.tsx",
       "src/api.ts",
       "src/signin.ts"
      ],
      "defs": [
       {
        "id": "bakery_site_src_api_order",
        "label": "order",
        "file": "src/api.ts",
        "line": 5,
        "kind": "function"
       },
       {
        "id": "bakery_site_src_api_menu",
        "label": "menu",
        "file": "src/api.ts",
        "line": 1,
        "kind": "function"
       },
       {
        "id": "bakery_site_src_orderform_orderform",
        "label": "OrderForm",
        "file": "src/OrderForm.tsx",
        "line": 4,
        "kind": "function"
       },
       {
        "id": "bakery_site_src_signin_signin",
        "label": "signIn",
        "file": "src/signin.ts",
        "line": 1,
        "kind": "function"
       },
       {
        "id": "bakery_site_src_menu_menu",
        "label": "Menu",
        "file": "src/Menu.tsx",
        "line": 4,
        "kind": "function"
       }
      ]
     },
     {
      "id": "bakery_site_part_server",
      "label": "server",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "structure",
      "kind": "part",
      "file_count": 1,
      "test_count": 0,
      "files": [
       "server/index.js"
      ],
      "defs": []
     },
     {
      "id": "bakery_site_route_get_health",
      "label": "GET /health",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "entry",
      "kind": "route",
      "method": "GET",
      "path": "/health"
     },
     {
      "id": "bakery_site_setting_api_url",
      "label": "API_URL",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "connections",
      "kind": "setting"
     },
     {
      "id": "bakery_site_url_get_api_menu",
      "label": "GET /api/menu/",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "connections",
      "kind": "url",
      "method": "GET",
      "host": "",
      "path": "/api/menu/"
     },
     {
      "id": "bakery_site_url_post_api_orders",
      "label": "POST /api/orders/",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "connections",
      "kind": "url",
      "method": "POST",
      "host": "",
      "path": "/api/orders/"
     },
     {
      "id": "bakery_site_url_get_accounts_google_com_o_oauth2_v2_auth",
      "label": "GET accounts.google.com/o/oauth2/v2/auth",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "connections",
      "kind": "url",
      "method": "GET",
      "host": "accounts.google.com",
      "path": "/o/oauth2/v2/auth"
     },
     {
      "id": "bakery_site_host_accounts_google_com",
      "label": "accounts.google.com",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "connections",
      "kind": "service"
     },
     {
      "id": "bakery_site_file_readme_md",
      "label": "README.md",
      "file_type": "document",
      "source_file": "README.md",
      "source_location": "L1",
      "repo": "bakery-site",
      "layer": "runs",
      "kind": "readme",
      "text": "# Bakery site\n\nThe web site of the bakery: the menu and the order form."
     },
     {
      "id": "bakery_site_file_package_json",
      "label": "package.json",
      "file_type": "document",
      "source_file": "package.json",
      "source_location": "L1",
      "repo": "bakery-site",
      "layer": "runs",
      "kind": "manifest",
      "package": "bakery-site",
      "dependencies": [
       "react"
      ]
     },
     {
      "id": "bakery_site_command_build",
      "label": "npm script build",
      "file_type": "concept",
      "source_file": "",
      "source_location": "",
      "repo": "bakery-site",
      "layer": "entry",
      "kind": "job",
      "job": "command"
     },
     {
      "id": "bakery_site_file_env_example",
      "label": ".env.example",
      "file_type": "document",
      "source_file": ".env.example",
      "source_location": "L1",
      "repo": "bakery-site",
      "layer": "runs",
      "kind": "settings"
     }
    ],
    "links": [
     {
      "source": "bakery_site_file_env_example",
      "target": "bakery_site_setting_api_url",
      "relation": "declares_setting",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_site_file_package_json",
      "target": "bakery_site_command_build",
      "relation": "runs_job",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "entry"
     },
     {
      "source": "bakery_site_part_server",
      "target": "bakery_site_route_get_health",
      "relation": "serves",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "entry"
     },
     {
      "source": "bakery_site_part_src",
      "target": "bakery_site_host_accounts_google_com",
      "relation": "uses_service",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_site_part_src",
      "target": "bakery_site_setting_api_url",
      "relation": "reads_setting",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_site_part_src",
      "target": "bakery_site_url_get_accounts_google_com_o_oauth2_v2_auth",
      "relation": "calls_url",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_site_part_src",
      "target": "bakery_site_url_get_api_menu",
      "relation": "calls_url",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     },
     {
      "source": "bakery_site_part_src",
      "target": "bakery_site_url_post_api_orders",
      "relation": "calls_url",
      "confidence": "EXTRACTED",
      "confidence_score": 1,
      "weight": 1,
      "layer": "connections"
     }
    ]
   },
   "counts": {
    "entries": 0,
    "eligible": 0,
    "parsed": 5,
    "broken": 0,
    "failed": 0,
    "parts": 2
   }
  }
 ],
 "meta": {
  "links": [
   {
    "kind": "route",
    "from": {
     "repo": "bakery-site",
     "id": "bakery_site_url_get_api_menu",
     "label": "GET /api/menu/"
    },
    "to": {
     "repo": "bakery-orders",
     "id": "bakery_orders_route_get_api_menu",
     "label": "GET /api/menu/"
    },
    "via": "GET /api/menu/",
    "confidence": "INFERRED",
    "confidence_score": 0.85
   },
   {
    "kind": "route",
    "from": {
     "repo": "bakery-site",
     "id": "bakery_site_url_post_api_orders",
     "label": "POST /api/orders/"
    },
    "to": {
     "repo": "bakery-orders",
     "id": "bakery_orders_route_post_api_orders",
     "label": "POST /api/orders/"
    },
    "via": "POST /api/orders/",
    "confidence": "INFERRED",
    "confidence_score": 0.85
   }
  ],
  "services": [
   {
    "name": "AWS",
    "repos": [
     "bakery-orders"
    ]
   },
   {
    "name": "SQL database",
    "repos": [
     "bakery-orders"
    ]
   },
   {
    "name": "SendGrid",
    "repos": [
     "bakery-orders"
    ]
   },
   {
    "name": "Sentry",
    "repos": [
     "bakery-orders"
    ]
   },
   {
    "name": "Stripe",
    "repos": [
     "bakery-orders"
    ]
   },
   {
    "name": "accounts.google.com",
    "repos": [
     "bakery-site"
    ]
   },
   {
    "name": "kitchen.example.com",
    "repos": [
     "bakery-orders"
    ]
   }
  ],
  "settings": [],
  "questions": []
 },
 "answer": {
  "purpose": "Bakery orders lets the customers of a small bakery choose bread and cakes on a web site and order them for pick-up, and lets the bakers see what to bake.",
  "parts": [
   {
    "id": "bakery_orders_part_app_routes",
    "name": "The order desk",
    "job": "Takes an order from the web site, shows the menu and an order that was placed, and tells the kitchen's own system to bake it.",
    "sources": [
     "bakery_orders_part_app_routes",
     "bakery_orders_route_post_api_orders",
     "bakery_orders_route_get_api_menu",
     "bakery_orders_url_post_kitchen_example_com_v1_bake"
    ]
   },
   {
    "id": "bakery_orders_part_app",
    "name": "The order book",
    "job": "Starts the order system when it starts. Seam sees no tool and no other part that it uses.",
    "sources": [
     "bakery_orders_part_app"
    ]
   },
   {
    "id": "bakery_orders_part_app_services",
    "name": "The back office",
    "job": "Keeps the orders and the products of the bakery in its database, takes the card payment for an order, e-mails the customer, keeps the photos of the cakes and reports its own errors.",
    "sources": [
     "bakery_orders_part_app_services",
     "bakery_orders_table_orders",
     "bakery_orders_table_products",
     "bakery_orders_service_stripe",
     "bakery_orders_service_sendgrid",
     "bakery_orders_service_aws",
     "bakery_orders_service_sentry"
    ]
   },
   {
    "id": "bakery_site_part_src",
    "name": "The shop window",
    "job": "The pages that customers see: the menu and the order form. They ask the order desk for the menu and send each order to it.",
    "sources": [
     "bakery_site_part_src",
     "bakery_site_url_get_api_menu",
     "bakery_site_url_post_api_orders"
    ]
   },
   {
    "id": "bakery_site_part_server",
    "name": "The site's own server",
    "job": "Serves the web site and answers a check that it is alive.",
    "sources": [
     "bakery_site_part_server",
     "bakery_site_route_get_health"
    ]
   }
  ],
  "flows": [
   {
    "name": "A customer orders",
    "steps": [
     "The customer fills in the order form on the web site.",
     "The site sends the order to the order desk.",
     "The order desk hands the order to the back office, which writes it in the database.",
     "The back office takes the card payment and e-mails the customer.",
     "The order desk tells the kitchen's own system to bake it."
    ],
    "sources": [
     "bakery_site_url_post_api_orders",
     "bakery_orders_route_post_api_orders",
     "bakery_orders_table_orders",
     "bakery_orders_service_stripe",
     "bakery_orders_service_sendgrid",
     "bakery_orders_url_post_kitchen_example_com_v1_bake"
    ]
   },
   {
    "name": "A customer reads the menu",
    "steps": [
     "The web site asks the order desk for the menu.",
     "The order desk answers from the products that the back office keeps."
    ],
    "sources": [
     "bakery_site_url_get_api_menu",
     "bakery_orders_route_get_api_menu",
     "bakery_orders_table_products"
    ]
   },
   {
    "name": "A photo of a cake is kept",
    "steps": [
     "The back office receives the photo of a cake.",
     "It keeps the photo in a storage space of AWS."
    ],
    "sources": [
     "bakery_orders_part_app_services",
     "bakery_orders_service_aws"
    ]
   }
  ],
  "questions": [
   "The kitchen's own system is at kitchen.example.com, a service that Seam does not know. What is it?"
  ]
 }
};
