
# College project
---
### Statement 
> Cost-Aware Serverless API Composition - In this project, a single user request often needs results from multiple serverless functions, which increases execution time and cloud cost. The request first reaches any API Gateway, which forwards it to a special “composer” function running on AWS Lambda. This composer decides how to fulfill the request in the cheapest and fastest way by choosing which functions to call, skipping unnecessary ones, or combining multiple steps into fewer executions. After selecting the best execution path, the composer triggers the required functions and returns the final response to the user. By intelligently selecting function paths instead of blindly calling all services, the system reduces both total execution cost and response time compared to a normal serverless API workflow.

---

## Project details

The project contains a minimal model of **E-commers** backend which can be deployed on the 
**Aws lambda**.

**Stack** : postgresql, node, express, severless, promithius, loki, prisma, redis, aws.

### Schema Design
User Table
```sql
CREATE TABLE Users (  
    user_id SERIAL PRIMARY KEY,  
    username VARCHAR(50) UNIQUE NOT NULL,  
    password_hash VARCHAR(255) NOT NULL,  
    email VARCHAR(100) UNIQUE NOT NULL,  
    first_name VARCHAR(50),  
    last_name VARCHAR(50),  
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP  
);
```

Products Table
```sql
CREATE TABLE Products (  
    product_id SERIAL PRIMARY KEY,  
    name VARCHAR(100) NOT NULL,  
    description TEXT,  
    price DECIMAL(10, 2) NOT NULL,  
    stock_quantity INT NOT NULL,  
    category_id INT,  
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,  
    FOREIGN KEY (category_id) REFERENCES Categories(category_id)  
);
```

Categories Table
```sql
CREATE TABLE Categories (  
    category_id SERIAL PRIMARY KEY,  
    name VARCHAR(100) NOT NULL  
);
```

OrdersItems Table
```sql
CREATE TABLE OrderItems (  
    order_item_id SERIAL PRIMARY KEY,  
    order_id INT NOT NULL,  
    product_id INT NOT NULL,  
    quantity INT NOT NULL,  
    price DECIMAL(10, 2) NOT NULL,  
    FOREIGN KEY (order_id) REFERENCES Orders(order_id),  
    FOREIGN KEY (product_id) REFERENCES Products(product_id)  
);
```

CartItems Table
```sql
CREATE TABLE CartItems (  
    cart_item_id SERIAL PRIMARY KEY,  
    user_id INT NOT NULL,  
    product_id INT NOT NULL,  
    quantity INT NOT NULL,  
    FOREIGN KEY (user_id) REFERENCES Users(user_id),  
    FOREIGN KEY (product_id) REFERENCES Products(product_id)  
);
```

Reviews Table 
```sql
CREATE TABLE Reviews (  
    review_id SERIAL PRIMARY KEY,  
    user_id INT NOT NULL,  
    product_id INT NOT NULL,  
    rating INT CHECK (rating >= 1 AND rating <= 5),  
    comment TEXT,  
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,  
    FOREIGN KEY (user_id) REFERENCES Users(user_id),  
    FOREIGN KEY (product_id) REFERENCES Products(product_id)  
);
```

Payments Table
```sql
CREATE TABLE Payments (  
    payment_id SERIAL PRIMARY KEY,  
    order_id INT NOT NULL,  
    payment_method VARCHAR(50),  
    amount DECIMAL(10, 2) NOT NULL,  
    status VARCHAR(50),  
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,  
    FOREIGN KEY (order_id) REFERENCES Orders(order_id)  
);
```


Indexes 
```sql
CREATE INDEX idx_users_email ON Users(email);  
CREATE INDEX idx_products_category_id ON Products(category_id);  
CREATE INDEX idx_orders_user_id ON Orders(user_id);
```


### API Designs

All the api-Endpoint can only be access through the composer function.
Each endpoint will be a event.

#### Auth & User APIs

POST   /user/register  : register
```json
request: {
"username":"zhankrut",
"firstname": "zhankrut",
"lastname": "verma",
"email": "zhankrutverma2802@gmail.com",
"password": "zhankrut"
}

response: 200, 400, 403, 500
```
POST   /user/login : login
```json
{
"username": "zhankrut",
"email": "zhankrutverma2802@gmail.com",
"password": "zhankrut"
}

response: 200, 401, 404, 500
```
POST   /user/logout : logout
```json
{}
response: 200, 500
```
POST   /user/change-password: updatePassword
```json
{
"email": "zhankrutverma2802@gmail.com",
"password": "zhankrut",
"newPassword": "zhankrut@123"
}

resposne: 200, 403, 404, 500
```
GET    /user/profile : profileView
```json
{
"userId": "ahdklhglsl"
}
response: 200, 500
```
PUT    /user/profile : updateProfile
```json
{
"username": "sldkhglsahgl",
"firstname": "shahil",
"lastname": "verma"
}

response: 200, 403, 404, 500
```
DELETE /user/account : AccountDelete
```json
{
"userId": "adskghalshg",
"email": "zhankrutverma2802@gmail.com",
"password": "zhankrut@123"
}
response: 200, 403, 404, 500
```

---
#### Category APIs

POST   /categories : createCategory
```json
{
"categoryName": "electronics",
}

response: 200, 
```
GET    /categories : getAllCategory
```json
{} 
response: 200,
```
GET    /categories/{category_id} : getCategoryById
```json
{ }
response: 200,
```
PUT    /categories/{category_id} : updateCategoryById
```json
{ 
"categoryName": "newName",
}
response: 200,
```
DELETE /categories/{category_id} : deleteCategory
```json
{ }
response: 200,
```

---
#### Product APIs

POST   /products : createProduct
```json
{
"name": "watch",
"description" : "watch with leather strap",
"price": 1599,
"stock_quantity": 50,
"categoryId": 784,
}

response: 200, 403, 500
```
GET    /products : getAllProducts
```json
{ }

response: 200, 403, 500
```
GET    /products/{product_id} : getProductById
```json
{ }

response: 200, 500
```
PUT    /products/{product_id} : updateProductById
```json
{
"name": "titan watch",
"description": "watch with vegan leather strap",
"price": 1299,
"stocke_quantity": 45,
categoryId: 784,
}

response: 200, 500
```
DELETE /products/{product_id} : deleteProductById
```json
{ }

response: 200, 500, 403
```
---
#### Product Filters (important for composition logic)

GET    /products/category/{category_id} : getProductByCategory
```json
{}
// returns all the product in given category
response: 200, 500 
```
GET    /products/search?query= : getProuductByquery
```json
{}

response: 200, 500
```
GET    /products/price-range?min=&max= : getProductInRange
```json
{}
// returns all the product in given range
response: 200, 500
```

---
#### Cart APIs

POST   /cart/add : addToCart
```json
{
"user_id": 123,
"product_id":784,
"quantity": 2,
}

response: 200, 500
```
GET    /cart : getItemsCart
```json
{}

response: 200, 500
```
PUT    /cart/update/{cart_item_id} : updateCartbyId
```json
{
"quantity": 1
}

response: 200, 500, 403
```
DELETE /cart/remove/{cart_item_id} : deleteItemCartById
```json
{}

response: 200, 500, 403
```
DELETE /cart/clear : clearAllFromCart
```json
{}

response: 200, 500, 403
```

---
#### Order APIs

POST   /orders/create : createOrder
```json
{
productid: 345,
quantity: 3,
}

response : 200, 500
```
GET    /orders : getAllOrder
```json
{
userId: 'ahgladskhglksjdl',
}

response: 200, 500
```
GET    /orders/{order_id} : getOrderById
```json
{}

response: 200, 500, 403
```
PUT    /orders/{order_id}/cancel: cancelOrderById
```json
{}

response: 200, 500, 403
```

---
#### Payment APIs

POST   /payments/initiate : initiatePayment
POST   /payments/confirm : paymentConfirm
GET    /payments/{payment_id} : getPayment
GET    /orders/{order_id}/payment : getPaymentOfOrderById

---
#### Review APIs

POST   /reviews : makeReview
GET    /products/{product_id}/reviews : getReviewOfProductById
PUT    /reviews/{review_id} : updateReviewById
DELETE /reviews/{review_id} : deleteReviewById

---
#### Inventory / Stock APIs (Very useful for cost-aware logic)

GET    /inventory/{product_id}
PUT    /inventory/update/{product_id}

---
#### Composite APIs (KEY FOR  PROJECT)

GET /compose/product/{product_id}

---
#### Admin APIs

GET    /admin/users 
GET    /admin/orders
GET    /admin/payments
GET    /admin/reports/sales

---

## Composer function
 
- Uses **DAG(direct acyclic graph)** to handle the requests.
- Uses **DFS** to search for the lambdas to execute.
- Handles Authorization and Authentication 
- Decides Order of execution
- should **Serialize** and give a proper response.
- should store the dependency of the function on other function 
- should store the details of the arguments required for the each function
- should be able to reinitialize the request upon Failure.

make graph based on the event.