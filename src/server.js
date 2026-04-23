import { createApp } from "./presentation/http/app.js";
import { createConfig } from "./shared/config.js";

const config = createConfig();
const app = createApp({ config });

app.listen(config.port, () => {
  console.log(`AI Nutrition API running on http://localhost:${config.port}`);
});
