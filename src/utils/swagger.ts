const swaggerDefinition = {
  openapi: "3.0.0",
  info: {
    title: "E-Commerce Serverless API",
    version: "1.0.0",
    description:
      "Cost-Aware Serverless API Composition – E-commerce backend with DAG/DFS composer, OTP email auth, Redis caching, Prometheus metrics, and Loki logging.",
    contact: { name: "Zhankrut", email: "zhankrutverma2802@gmail.com" },
  },
  servers: [
    { url: "http://localhost:4000", description: "Plain Express Dev" },
    { url: "http://localhost:3000/dev", description: "Serverless Offline" },
  ],
  components: {
    securitySchemes: {
      BearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  tags: [
    { name: "User", description: "Auth, OTP verification & user profile" },
    { name: "Category", description: "Product category management" },
    { name: "Product", description: "Product CRUD & filters" },
    { name: "Cart", description: "Shopping cart operations" },
    { name: "Order", description: "Order management" },
    { name: "Payment", description: "Payment processing" },
    { name: "Review", description: "Product reviews" },
    { name: "Inventory", description: "Stock management" },
    { name: "Composer", description: "Cost-aware API composition" },
    { name: "Admin", description: "Administrative endpoints" },
  ],
};

export const swaggerOptions = {
  swaggerDefinition,
  apis: ["./src/features/**/*.ts"],
};
