import { Client } from '@gradio/client';

const TRELLIS_SPACE = 'trellis-community/TRELLIS';

/**
 * Generates a full 3D .glb character model from a JPG image using
 * Microsoft TRELLIS via the public Hugging Face Space (free, no API key required).
 */
export async function generate3DWithTrellis(file, onProgress) {
  onProgress?.('Conectando ao servidor TRELLIS...');
  const client = await Client.connect(TRELLIS_SPACE);

  onProgress?.('Iniciando sessão TRELLIS...');
  try {
    await client.predict('/start_session', {});
  } catch {
    // Some sessions initialize lazily
  }

  onProgress?.('Recortando fundo e preparando personagem...');
  let processedImage = file;
  try {
    const prep = await client.predict('/preprocess_image', { image: file });
    if (prep?.data?.[0]) {
      processedImage = prep.data[0];
    }
  } catch (err) {
    console.warn('Usando imagem original no TRELLIS:', err);
  }

  onProgress?.('Gerando malha 3D e texturas no TRELLIS (pode levar ~20–40s)...');
  const result = await client.predict('/generate_and_extract_glb', {
    image: processedImage,
    multiimages: [],
    seed: 0,
    ss_guidance_strength: 7.5,
    ss_sampling_steps: 12,
    slat_guidance_strength: 3,
    slat_sampling_steps: 12,
    multiimage_algo: 'stochastic',
    mesh_simplify: 0.95,
    texture_size: 1024,
  });

  const outputs = result?.data || [];
  // outputs[1] = Extracted GLB/Gaussian, outputs[2] = Download GLB
  const glbObj = outputs[2] || outputs[1];
  const glbUrl = typeof glbObj === 'string' ? glbObj : glbObj?.url;

  if (!glbUrl) {
    throw new Error('TRELLIS não retornou a URL do arquivo .glb.');
  }

  return glbUrl;
}
