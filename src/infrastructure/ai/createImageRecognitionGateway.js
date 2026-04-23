import { MockImageRecognitionGateway } from "./mockImageRecognitionGateway.js";
import { OpenAiImageRecognitionGateway } from "./openAiImageRecognitionGateway.js";

export function createImageRecognitionGateway(config) {
  if (config.aiProvider === "openai") {
    return new OpenAiImageRecognitionGateway({
      apiKey: config.openAiApiKey,
      model: config.openAiVisionModel,
      baseUrl: config.openAiBaseUrl,
    });
  }

  return new MockImageRecognitionGateway();
}
