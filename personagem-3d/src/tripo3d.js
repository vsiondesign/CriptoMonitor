/**
 * Tripo3D API client (via /api/tripo Vite proxy)
 * 1. Upload JPG -> image_token
 * 2. Create image_to_model task -> task_id
 * 3. Poll task until success -> .glb model URL
 */

export async function generate3DWithTripo(file, apiKey, onProgress) {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Chave da API Tripo3D não configurada.');
  }

  const headers = {
    Authorization: `Bearer ${apiKey.trim()}`,
  };

  // 1. Upload JPG
  onProgress?.('Enviando imagem JPG para o Tripo3D...');
  const formData = new FormData();
  formData.append('file', file);

  const uploadRes = await fetch('/api/tripo/upload', {
    method: 'POST',
    headers,
    body: formData,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(`Erro no upload Tripo3D (${uploadRes.status}): ${errText}`);
  }

  const uploadJson = await uploadRes.json();
  const imageToken = uploadJson?.data?.image_token;
  if (!imageToken) {
    throw new Error('Tripo3D não retornou image_token.');
  }

  // 2. Create image_to_model task
  onProgress?.('Iniciando geração 3D no Tripo3D...');
  const taskRes = await fetch('/api/tripo/task', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'image_to_model',
      file: {
        type: 'jpg',
        file_token: imageToken,
      },
    }),
  });

  if (!taskRes.ok) {
    const errText = await taskRes.text();
    throw new Error(`Erro ao criar tarefa Tripo3D (${taskRes.status}): ${errText}`);
  }

  const taskJson = await taskRes.json();
  const taskId = taskJson?.data?.task_id;
  if (!taskId) {
    throw new Error('Tripo3D não retornou task_id.');
  }

  // 3. Poll until completion
  while (true) {
    await new Promise((r) => setTimeout(r, 2500));

    const statusRes = await fetch(`/api/tripo/task/${taskId}`, { headers });
    if (!statusRes.ok) {
      throw new Error(`Erro ao consultar tarefa Tripo3D (${statusRes.status})`);
    }

    const statusJson = await statusRes.json();
    const task = statusJson?.data;
    const status = task?.status;
    const progress = task?.progress ?? 0;

    if (status === 'success') {
      const modelUrl = task?.output?.pbr_model || task?.output?.model;
      if (!modelUrl) {
        throw new Error('Tripo3D concluiu, mas não retornou URL do modelo .glb.');
      }
      return modelUrl;
    }

    if (status === 'failed' || status === 'cancelled' || status === 'unknown') {
      throw new Error(`Geração Tripo3D falhou (status: ${status}).`);
    }

    onProgress?.(`Gerando modelo 3D no Tripo3D... ${progress}%`);
  }
}
