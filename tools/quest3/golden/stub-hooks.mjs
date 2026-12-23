// Podmienia moduły zależne od przeglądarki, żeby core/player.js działał w Node z prawdziwym cannon-es i Three.js.
const STUBBED = new Set(['engine', 'avatar', 'economy', 'terminal', 'network', 'haptics', 'audio', 'diag']);
export async function resolve(specifier, context, next) {
    const m = /^\.\/([a-z]+)\.js$/.exec(specifier);
    if (m && STUBBED.has(m[1]) && context.parentURL && /\/core\/(player|gridmaze)\.js$/.test(context.parentURL)) return { url: new URL('./stubs.mjs', import.meta.url).href, shortCircuit: true };
    return next(specifier, context);
}
