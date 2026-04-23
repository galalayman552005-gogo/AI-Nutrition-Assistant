export class MockImageRecognitionGateway {
  async detectFoods({ imageUrl, imageBase64 }) {
    const seed = imageUrl || imageBase64 ? "meal" : "default";

    if (seed === "default") {
      return [
        { label: "Rice", confidence: 0.97, estimatedGrams: 180 },
        { label: "Chicken", confidence: 0.92, estimatedGrams: 150 },
        { label: "Salad", confidence: 0.81, estimatedGrams: 90 },
      ];
    }

    return [
      { label: "Banana", confidence: 0.95, estimatedGrams: 120 },
      { label: "Egg", confidence: 0.78, estimatedGrams: 55 },
    ];
  }
}
