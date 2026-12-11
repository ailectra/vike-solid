export { useConfig };

import type { PageContext, PageContextClient } from "vike/types";
import type { PageContextInternal } from "../../types/PageContext.js";
import type { ConfigFromHook } from "../../types/Config.js";
import { usePageContext } from "../usePageContext.js";
import { getPageContext } from "vike/getPageContext";
import { applyHeadSettings } from "../../integration/applyHeadSettings.jsx";
import { getHeadTags } from "../../integration/getHeadTags.js";
import { useHead } from "@solidjs/web";
import { getOwner } from "solid-js";
import { assertWarning } from "../../utils/assert.js";

function useConfig(): (config: ConfigFromHook) => void {
  // Vike hook
  let pageContext = getPageContext({ asyncHook: false }) as PageContext & PageContextInternal;

  // Component
  if (!pageContext) pageContext = usePageContext() as PageContext & PageContextInternal;
  return (config: ConfigFromHook) => {
    if (!("_headAlreadySet" in pageContext)) {
      setPageContextConfigFromHook(config, pageContext);
    } else {
      if (typeof window !== "undefined") applyHead(config, pageContext as PageContextClient);
    }
  };
}

function setPageContextConfigFromHook(config: ConfigFromHook, pageContext: PageContextInternal) {
  pageContext._configFromHook ??= {};
  Object.assign(pageContext._configFromHook, config);
}

function applyHead(config: ConfigFromHook, pageContext: PageContextClient) {
  const { title, lang, description } = config;
  // Inside a component: in Solid's head, which takes precedence over HeadSettings, and removes the tags along with the component
  if (getOwner()) {
    const nullSettings = (["title", "description", "image", "favicon", "viewport"] as const).filter(
      (name) => config[name] === null,
    );
    // Upon hydration, HeadSettings already reads the `null` set while rendering on the server
    assertWarning(
      pageContext.isHydration || nullSettings.length === 0,
      `[vike-solid] Setting ${nullSettings.join(", ")} to null with useConfig() or <Config> inside a component doesn't remove the tag upon client-side navigation: Solid's head can only add or replace tags, so the value set elsewhere (e.g. in +config) stays. The server-rendered HTML isn't affected.`,
    );
    useHead(getHeadTags(config));
    applyHeadSettings(undefined, lang, undefined);
  } else {
    applyHeadSettings(title, lang, description);
  }
}
