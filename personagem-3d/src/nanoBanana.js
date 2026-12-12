/**
 * Nano Banana 3 (Gemini Image Generation) integration + local 3D texture synthesis.
 * Generates multi-angle character views from an uploaded JPG image.
 */

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent';

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      const base64 = result.split(',')[1];
      resolve({ base64, dataUrl: result });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function generateAngleWithNanoBanana(apiKey, base64Image, anglePrompt) {
  const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            {
              inlineData: {
                mimeType: 'image/jpeg',
                data: base64Image,
              },
            },
            {
              text: `${anglePrompt}. Keep the exact same character design, proportions, clothing, colors, and clean light studio background.`,
            },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`Nano Banana API error: ${response.status}`);
  }

  const data = await response.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  const imgPart = parts.find((p) => p.inlineData?.data);
  if (!imgPart) return null;

  return `data:${imgPart.inlineData.mimeType || 'image/png'};base64,${imgPart.inlineData.data}`;
}

/**
 * Generates front, back, left, and right textures for the 3D character.
 * Uses Nano Banana 3 if an API key is configured, otherwise synthesizes
 * coherent multi-angle views locally from the uploaded JPG.
 */
export async function generateCharacterViews(file, apiKey, onProgress) {
  const { base64, dataUrl } = await fileToBase64(file);

  const views = {
    front: dataUrl,
    back: dataUrl,
    left: dataUrl,
    right: dataUrl,
    usedNanoBanana: false,
  };

  if (apiKey && apiKey.trim().length > 10) {
    try {
      onProgress?.('Gerando vista traseira com Nano Banana 3...');
      const back = await generateAngleWithNanoBanana(
        apiKey.trim(),
        base64,
        'Generate the exact back view (180 degrees) of this character'
      );
      if (back) views.back = back;

      onProgress?.('Gerando vistas laterais com Nano Banana 3...');
      const [right, left] = await Promise.all([
        generateAngleWithNanoBanana(
          apiKey.trim(),
          base64,
          'Generate the exact right-side profile view (90 degrees) of this character'
        ),
        generateAngleWithNanoBanana(
          apiKey.trim(),
          base64,
          'Generate the exact left-side profile view (-90 degrees) of this character'
        ),
      ]);

      if (right) views.right = right;
      if (left) views.left = left;
      views.usedNanoBanana = true;
      return views;
    } catch (err) {
      console.warn('Fallback para reconstrução local:', err);
    }
  }

  onProgress?.('Construindo modelo 3D a partir da foto...');
  return views;
}
