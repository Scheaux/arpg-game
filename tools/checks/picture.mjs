// The picture itself: a fight in the castle, with a cut thrall in it, drawn without a complaint.
import sharp from 'sharp';
const stats = async p => {
  const { channels } = await sharp(await p.screenshot())
    .removeAlpha()
    .stats();
  return { mean: channels.reduce((n, c) => n + c.mean, 0) / 3, spread: channels.reduce((n, c) => n + c.stdev, 0) / 3 };
};
export const early = true;
export async function drive({ open, ok }) {
  const p = await open('?test&look=castle&q=low', 480, 300),
    draw = () =>
      p.evaluate(async () => {
        for (let i = 0; i < 2; i++) {
          lab.draw();
          await new Promise(requestAnimationFrame);
        }
      });
  await p.addStyleTag({ content: '#panel,#top{display:none}' });
  await p.evaluate(() => lab.seek(1.2));
  await draw();
  const a = await stats(p);
  await p.evaluate(() => {
    lab.ui.view = 'close';
    lab.seek(0.3);
  });
  await draw();
  const c = await stats(p);
  ok(
    'the castle is drawn, and changes with the camera',
    a.spread > 8 && c.spread > 8 && Math.abs(a.mean - c.mean) + Math.abs(a.spread - c.spread) > 0.5,
    `brightness ${a.mean.toFixed(0)} ± ${a.spread.toFixed(0)}, close ${c.mean.toFixed(0)} ± ${c.spread.toFixed(0)}`,
  );
}
