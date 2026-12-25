import { SRGBColorSpace, NoColorSpace, RepeatWrapping, Texture } from 'three/webgpu';

/** A picture for a surface, unpacked beside the game and not in the frame that first shows it. */
export async function image(url: string, srgb = false, sharp = 8): Promise<Texture> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  const t = new Texture(await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  t.flipY = false;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = sharp;
  t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
  t.needsUpdate = true;
  return t;
}
