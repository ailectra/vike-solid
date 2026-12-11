export { HeadSettings };

import { useHead } from "@solidjs/web";
import type { PageContext } from "vike/types";
import { usePageContext } from "../hooks/usePageContext.js";
import type { PageContextInternal } from "../types/PageContext.js";
import { getHeadSetting } from "./getHeadSetting.js";
import { getHeadTags, type Viewport } from "./getHeadTags.js";

// Registered before the page's components, so that the useHead() calls of the app take precedence
function HeadSettings() {
  const pageContext = usePageContext() as PageContext & PageContextInternal;
  useHead(() => {
    const viewport = getHeadSetting<Viewport>("viewport", pageContext);
    return getHeadTags({
      title: getHeadSetting("title", pageContext),
      description: getHeadSetting("description", pageContext),
      image: getHeadSetting("image", pageContext),
      favicon: getHeadSetting("favicon", pageContext),
      // `null` removes the default
      viewport: viewport === undefined ? "responsive" : viewport,
    });
  });
  return null;
}
