/** The question whether a shader is ready, as KHR_parallel_shader_compile asks it */
const READY = 0x91b1;

/**
 * Lets the game write the next shaders while the graphics card is busy with the ones before. A browser needs an extension for that, and Firefox on Linux
 * has none: there the question whether a shader is ready stops everything until it is. But a fence behind the shader is only reached once it is ready,
 * and a fence can be looked at without waiting. three.js finds the extension and need not know what it is made of.
 */
export function meanwhile(gl: WebGL2RenderingContext) {
  if (gl.getExtension('KHR_parallel_shader_compile')) return;
  const extension = gl.getExtension.bind(gl) as (n: string) => any,
    ask = gl.getProgramParameter.bind(gl),
    fences = new Map<WebGLProgram, WebGLSync>();
  gl.getExtension = (n: string) => (n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: READY } : extension(n));
  gl.getProgramParameter = (p, what) => {
    if (what !== READY) return ask(p, what);
    const f = fences.get(p);
    if (!f) {
      fences.set(p, gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!);
      gl.flush();
      return false;
    }
    if (gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED) return false;
    gl.deleteSync(f);
    fences.delete(p);
    return true;
  };
}
