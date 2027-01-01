# Who can use which endpoint (SHOP-341, story SHOP-314)

Requirement 17: every role has its own privileges and they are not mixed.
Without a valid token a protected endpoint answers **401**, with the wrong role **403**.

- **Everyone**: also visitors who are not logged in.
- **Logged in**: any role, only the caller's own account.
- **Chat sides**: the customer or guest who started the chat and the agent who claimed it. Everyone else gets 404.

`tests/test_role_permissions.py` reads this table and compares it with the code.
**A new endpoint must be added here**, otherwise the test fails.

| Method | Endpoint | Allowed | Notes |
|---|---|---|---|
| GET | `/` | Everyone | |
| POST | `/register` | Everyone | always creates a Customer |
| POST | `/login` | Everyone | |
| GET | `/products` | Everyone | cost and deactivated products: only Product Manager; unpriced products: both managers |
| GET | `/products/{product_id}` | Everyone | same rule as the list |
| GET | `/products/{product_id}/reviews` | Everyone | only approved comments |
| GET | `/categories` | Everyone | |
| GET | `/me` | Logged in | |
| GET | `/profile` | Customer | |
| GET | `/cart` | Customer | |
| POST | `/cart/items` | Customer | |
| PATCH | `/cart/items/{product_id}` | Customer | |
| DELETE | `/cart/items/{product_id}` | Customer | |
| POST | `/cart/merge` | Customer | |
| POST | `/payment` | Customer | |
| POST | `/orders` | Customer | |
| GET | `/orders` | Customer | only their own |
| PATCH | `/orders/{order_id}/cancel` | Customer | only their own |
| POST | `/orders/{order_id}/refunds` | Customer | only their own |
| GET | `/wishlist` | Customer | |
| POST | `/wishlist` | Customer | |
| DELETE | `/wishlist/{product_id}` | Customer | |
| POST | `/products/{product_id}/reviews` | Customer | only delivered products |
| GET | `/products/{product_id}/my-review` | Customer | |
| PATCH | `/products/{product_id}/my-review` | Customer | |
| GET | `/notifications` | Customer | only their own |
| GET | `/notifications/unread/count` | Customer | |
| PATCH | `/notifications/{notification_id}/read` | Customer | only their own |
| GET | `/orders/{order_id}/invoice` | Customer, Sales Manager, Product Manager | a customer only their own |
| GET | `/orders/{order_id}/invoice/pdf` | Customer, Sales Manager, Product Manager | a customer only their own |
| PATCH | `/products/{product_id}/price` | Sales Manager | |
| POST | `/products/discount` | Sales Manager | |
| GET | `/sales/invoices` | Sales Manager | |
| GET | `/sales/revenue` | Sales Manager | |
| GET | `/refunds` | Sales Manager | |
| PATCH | `/refunds/{refund_id}/approve` | Sales Manager | |
| PATCH | `/refunds/{refund_id}/reject` | Sales Manager | |
| POST | `/products` | Product Manager | |
| PUT | `/products/{product_id}` | Product Manager | |
| DELETE | `/products/{product_id}` | Product Manager | |
| PATCH | `/products/{product_id}/stock` | Product Manager | |
| POST | `/categories` | Product Manager | |
| PATCH | `/categories/{category_id}` | Product Manager | |
| DELETE | `/categories/{category_id}` | Product Manager | |
| GET | `/invoices` | Product Manager | |
| GET | `/deliveries` | Product Manager | |
| GET | `/deliveries/orders` | Product Manager | |
| PATCH | `/orders/{order_id}/status` | Product Manager | |
| GET | `/reviews/pending` | Product Manager | |
| GET | `/reviews/pending/count` | Product Manager | |
| PATCH | `/reviews/{review_id}` | Product Manager | |
| GET | `/product-manager/check` | Product Manager | example from SHOP-81 |
| GET | `/support/chats` | Support Agent | |
| POST | `/support/chats/{conversation_id}/claim` | Support Agent | |
| GET | `/support/chats/{conversation_id}/customer` | Support Agent | only the agent who claimed the chat |
| POST | `/chat/conversations` | Everyone | staff get 403: only customers and guests start a chat |
| GET | `/chat/conversations/{conversation_id}/messages` | Chat sides | |
| POST | `/chat/conversations/{conversation_id}/close` | Chat sides | |
| POST | `/chat/conversations/{conversation_id}/attachments` | Chat sides | |
| GET | `/chat/attachments/{attachment_id}` | Chat sides | |
| WS | `/chat/ws/{conversation_id}` | Chat sides | |
