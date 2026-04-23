export class OpenAiImageRecognitionGateway {
  constructor({ apiKey, model, baseUrl }) {
    if (!apiKey) {
      throw new Error("OPENAI_API_KEY is required when AI_PROVIDER=openai");
    }

    this.apiKey = apiKey;
    this.model = model;
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async detectFoods({ imageUrl, imageBase64 }) {
    if (!imageUrl && !imageBase64) {
      return [];
    }

    const imageInput = imageBase64
      ? { type: "input_image", image_url: imageBase64 }
      : { type: "input_image", image_url: imageUrl };

    const response = await fetch(`${this.baseUrl}/responses`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        input: [
          {
            role: "user",
            content: [
              {
                type: "input_text",
                text: "Identify visible food items in this image. Return JSON only as an array of objects with keys: label, confidence, estimatedGrams. Confidence must be 0 to 1. estimatedGrams must be a number.",
              },
              imageInput,
            ],
          },
        ],
        text: {
          format: {
            type: "json_schema",
            name: "food_detection_result",
            schema: {
              type: "object",
              additionalProperties: false,
              properties: {
                foods: {
                  type: "array",
                  items: {
                    type: "object",
                    additionalProperties: false,
                    properties: {
                      label: { type: "string" },
                      confidence: { type: "number" },
                      estimatedGrams: { type: "number" },
                    },
                    required: ["label", "confidence", "estimatedGrams"],
                  },
                },
              },
              required: ["foods"],
            },
          },
        },
      }),
    });

    if (!response.ok) {
      const errorBody = await response.text();
      throw new Error(`OpenAI image recognition failed: ${response.status} ${errorBody}`);
    }

    const payload = await response.json();
    const content = payload.output?.[0]?.content?.[0];
    const parsed = content?.text ? JSON.parse(content.text) : null;

    if (!parsed || !Array.isArray(parsed.foods)) {
      throw new Error("OpenAI image recognition returned an invalid response shape");
    }

    return parsed.foods.map((food) => ({
      label: String(food.label),
      confidence: Number(food.confidence),
      estimatedGrams: Number(food.estimatedGrams),
    }));
  }
}
