let sharedAudioCtx: AudioContext | null = null;
let unlockBound = false;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    try {
      sharedAudioCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  return sharedAudioCtx;
}

export function bindAudioUnlockOnce(): () => void {
  if (typeof window === 'undefined' || unlockBound) {
    return () => {};
  }
  unlockBound = true;

  const unlock = () => {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {
        // Ignore resume failure
      });
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    unlockBound = false;
  };

  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock, { passive: true });

  return () => {
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
    unlockBound = false;
  };
}

function scheduleRadarTone(
  ctx: AudioContext,
  destination: AudioNode,
  startTime: number,
  freqHz: number,
  durationSec: number,
  peakGain: number,
) {
  const oscBody = ctx.createOscillator();
  const oscSparkle = ctx.createOscillator();
  const gain = ctx.createGain();

  oscBody.type = 'triangle';
  oscBody.frequency.setValueAtTime(freqHz, startTime);

  oscSparkle.type = 'sine';
  oscSparkle.frequency.setValueAtTime(freqHz * 2, startTime);

  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.007);
  gain.gain.exponentialRampToValueAtTime(peakGain * 0.45, startTime + durationSec * 0.38);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

  const sparkleGain = ctx.createGain();
  sparkleGain.gain.setValueAtTime(0.42, startTime);

  oscBody.connect(gain);
  oscSparkle.connect(sparkleGain);
  sparkleGain.connect(gain);
  gain.connect(destination);

  oscBody.start(startTime);
  oscSparkle.start(startTime);
  oscBody.stop(startTime + durationSec + 0.025);
  oscSparkle.stop(startTime + durationSec + 0.025);
}

function scheduleRadarSequence(ctx: AudioContext, destination: AudioNode, startTime: number) {
  // Crisp attention radar chime: F#5 -> B5 -> F#6 -> B5 -> F#6
  scheduleRadarTone(ctx, destination, startTime, 739.99, 0.11, 0.24);
  scheduleRadarTone(ctx, destination, startTime + 0.095, 987.77, 0.12, 0.26);
  scheduleRadarTone(ctx, destination, startTime + 0.19, 1479.98, 0.22, 0.3);
  scheduleRadarTone(ctx, destination, startTime + 0.36, 987.77, 0.1, 0.22);
  scheduleRadarTone(ctx, destination, startTime + 0.45, 1479.98, 0.32, 0.3);
}

export async function playAlertSound(repeatTwice = true): Promise<boolean> {
  const ctx = getAudioContext();
  if (!ctx) return false;

  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-14, ctx.currentTime);
    compressor.ratio.setValueAtTime(4, ctx.currentTime);
    compressor.connect(ctx.destination);

    const base = ctx.currentTime + 0.02;
    scheduleRadarSequence(ctx, compressor, base);

    if (repeatTwice) {
      scheduleRadarSequence(ctx, compressor, base + 0.88);
    }

    return true;
  } catch {
    return false;
  }
}
