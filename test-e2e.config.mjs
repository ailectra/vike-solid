export default {
  tolerateError,
};

function tolerateError({ logText }) {
  return [
    // Error: clientOnly() is deprecated — use <ClientOnly> https://vike.dev/ClientOnly
    "clientOnly() is deprecated",
    // Added by @solidjs/vite-plugin, until https://github.com/vikejs/vike/issues/3881 is released
    "export { $$moduleUrl }",
  ].some((txt) => logText.includes(txt));
}
