import { pipeline } from '@huggingface/transformers';

let depthPipelinePromise = null;

async function getDepthPipeline(onProgress) {
  if (!depthPipelinePromise) {
    onProgress?.('Carregando modelo de IA Depth-Anything-V2 (1ª vez)...');
    depthPipelinePromise = pipeline(
      'depth-estimation',
      'onnx-community/depth-anything-v2-small',
      { dtype: 'q8' }
    );
  }
  return depthPipelinePromise;
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

/**
 * Estimates a real AI depth map from an uploaded JPG using Depth-Anything-V2
 * running 100% locally and for free in the browser.
 */
export async function estimateDepthFromJPG(file, onProgress) {
  const dataUrl = await fileToDataUrl(file);
  const estimator = await getDepthPipeline(onProgress);

  onProgress?.('Analisando profundidade 3D da imagem...');
  const result = await estimator(dataUrl);
  const { depth } = result;

  return {
    dataUrl,
    depthData: depth.data,
    depthW: depth.width,
    depthH: depth.height,
  };
}
