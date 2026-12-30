/** Runs the backend on this computer: MONGODB_URI=… npm run api */
import http from "node:http";
import handler from "../api/index.js";

const port = process.env.PORT || 3000;
http.createServer(handler).listen(port, () => console.log(`http://localhost:${port}/api`));
