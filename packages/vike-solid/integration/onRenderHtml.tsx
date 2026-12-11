// https://vike.dev/onRenderHtml

import isBot from "isbot-fast";
import { HydrationScript, renderToStream, renderToString, type JSX } from "@solidjs/web";
import { For, Hydration, NoHydration } from "solid-js";
import { dangerouslySkipEscape, escapeInject, stampPipe } from "vike/server";
import type { OnRenderHtmlAsync, PageContextServer } from "vike/types";
import { PageContextProvider } from "../hooks/usePageContext.js";
import type { Head } from "../types/Config.js";
import type { PageContextInternal } from "../types/PageContext.js";
import { getTagAttributes, type TagAttributes } from "../utils/getTagAttributes.js";
import { isCallable } from "../utils/isCallable.js";
import { isNotNullish } from "../utils/isNotNullish.js";
import { isObject } from "../utils/isObject.js";
import { isType } from "../utils/isType.js";
import { getHeadSetting } from "./getHeadSetting.js";
import { getPageElement } from "./getPageElement.js";
import { HeadSettings } from "./HeadSettings.js";
import { configsClientSide } from "../hooks/useConfig/configsClientSide.js";
import { objectKeys } from "../utils/objectKeys.js";
import { includes } from "../utils/includes.js";

export { onRenderHtml };

type TPipe = Parameters<typeof stampPipe>[0];

const onRenderHtml: OnRenderHtmlAsync = async (
  pageContext: PageContextServer & PageContextInternal,
): ReturnType<OnRenderHtmlAsync> => {
  const document = () => getDocument(pageContext);
  const nonce = pageContext.cspNonce ?? undefined;
  const streamSetting = resolveStreamSetting(pageContext);
  const userAgent: string | undefined =
    pageContext.headers?.["user-agent"] ||
    // TODO/eventually: remove old way of acccessing the User Agent header.
    // @ts-expect-error Property 'userAgent' does not exist on type
    pageContext.userAgent;

  if (pageContext.Page && streamSetting.enable && !(userAgent && isBot(userAgent))) {
    const { headHtml, pipe } = await renderToStreamWithHead(document, nonce, streamSetting.type ?? "node");
    const head = insertHeadElements(headHtml, pageContext);
    removeServerOnlyConfigFromHook(pageContext);
    return escapeInject`<!DOCTYPE html>${dangerouslySkipEscape(head)}${pipe}`;
  }

  const html =
    pageContext.Page && userAgent && isBot(userAgent)
      ? await renderToStream(document, { nonce })
      : renderToString(document, { nonce });
  const htmlWithHead = insertHeadElements(html, pageContext);
  removeServerOnlyConfigFromHook(pageContext);
  return dangerouslySkipEscape(`<!DOCTYPE html>${htmlWithHead}`);
};

// The document shell isn't hydrated: the client hydrates only the page, inside #root
function getDocument(pageContext: PageContextServer & PageContextInternal) {
  const { htmlAttributes, bodyAttributes, rootAttributes } = resolveTagAttributes(pageContext);
  return (
    <NoHydration>
      <html {...htmlAttributes}>
        <head>
          <meta charset="UTF-8" />
          __VIKE_ASSETS_BEGIN__
          <PageContextProvider pageContext={pageContext}>
            {/* Otherwise rendered by the page */}
            {!pageContext.Page && <HeadSettings />}
            <For each={ensureArray(pageContext.config.Head).filter(isNotNullish)}>
              {(Head) => (isElement(Head) ? Head : <Head />)}
            </For>
          </PageContextProvider>
          <HydrationScript />
        </head>
        <body {...bodyAttributes}>
          <div {...rootAttributes}>{pageContext.Page && <Hydration>{getPageElement(pageContext)}</Hydration>}</div>
          __VIKE_ASSETS_END__
        </body>
      </html>
    </NoHydration>
  );
}

// Vike injects its tags only into the HTML before the stream, so the stream is held until Solid's shell has sent `</head>`
function renderToStreamWithHead(
  document: () => JSX.Element,
  nonce: string | undefined,
  type: "node" | "web",
): Promise<{ headHtml: string; pipe: TPipe }> {
  return new Promise((resolve, reject) => {
    let html = "";
    let target: { write: (chunk: string) => void; end: () => void } | undefined;
    let headSent = false;
    let ended = false;

    const pipeTo = (writable: NonNullable<typeof target>) => {
      writable.write(html);
      html = "";
      if (ended) writable.end();
      else target = writable;
    };
    const pipe: TPipe =
      type === "web"
        ? (writable: WritableStream) => {
            const writer = writable.getWriter();
            const encoder = new TextEncoder();
            // Rejected when the browser disconnects
            pipeTo({
              write: (chunk) => writer.write(encoder.encode(chunk)).catch(() => {}),
              end: () => writer.close().catch(() => {}),
            });
          }
        : (writable: { write: (chunk: string) => void; end: () => void }) => pipeTo(writable);
    stampPipe(pipe, type === "web" ? "web-stream" : "node-stream");

    renderToStream(document, { nonce }).pipe({
      write(chunk) {
        if (target) return target.write(chunk);
        html += chunk;
        if (headSent) return;
        const headEnd = html.indexOf("</head>");
        if (headEnd === -1) return;
        headSent = true;
        const headHtml = html.slice(0, headEnd + "</head>".length);
        html = html.slice(headHtml.length);
        resolve({ headHtml, pipe });
      },
      end() {
        ended = true;
        target?.end();
        if (!headSent) reject(new Error("[vike-solid] The HTML stream ended before sending </head>"));
      },
    });
  });
}

// Set by useConfig() and <Head> while rendering the page, i.e. after the document's <head> was rendered
function insertHeadElements(html: string, pageContext: PageContextServer & PageContextInternal) {
  pageContext._headAlreadySet = true;
  const headElementsHtml = ensureArray(pageContext._configFromHook?.Head)
    .filter(isNotNullish)
    .map((Head) => getHeadElementHtml(Head, pageContext))
    .join("");
  const headEnd = html.indexOf("</head>");
  return html.slice(0, headEnd) + headElementsHtml + html.slice(headEnd);
}

// Keep only what the client-side applies upon navigation, and remove the rest (HTML-only and/or non-serializable values
// such as <Head> components). https://github.com/vikejs/vike-vue/issues/233
function removeServerOnlyConfigFromHook(pageContext: PageContextInternal) {
  const configFromHook = pageContext._configFromHook;
  if (!configFromHook) return;
  objectKeys(configFromHook).forEach((configName) => {
    if (!includes(configsClientSide, configName)) delete configFromHook[configName];
  });
  // Remove it altogether if there isn't anything left, saving KBs sent to the client
  if (objectKeys(configFromHook).length === 0) delete pageContext._configFromHook;
}

function getHeadElementHtml(Head: Head, pageContext: PageContextServer): string {
  let headElement: () => JSX.Element;
  if (isElement(Head)) {
    headElement = () => Head;
  } else {
    headElement = () => (
      <PageContextProvider pageContext={pageContext}>
        <Head />
      </PageContextProvider>
    );
  }
  const headElementHtml = renderToString(headElement, { nonce: pageContext.cspNonce ?? undefined });
  return headElementHtml;
}
function isElement(value: unknown): value is JSX.Element {
  return !isCallable(value);
}
function ensureArray<T>(a: T) {
  if (typeof a === "undefined" || a === null) return [];
  if (Array.isArray(a)) return a;
  return [a];
}

function resolveTagAttributes(pageContext: PageContextServer) {
  let lang = getHeadSetting<string | null>("lang", pageContext);
  // Don't set `lang` to its default value if it's `null` (so that users can set it to `null` in order to remove the default value)
  if (lang === undefined) lang = "en";

  const bodyAttributes = mergeTagAttributesList(getHeadSetting<TagAttributes[]>("bodyAttributes", pageContext));
  const htmlAttributes = mergeTagAttributesList(getHeadSetting<TagAttributes[]>("htmlAttributes", pageContext));
  const rootAttributes = mergeTagAttributesList(getHeadSetting<TagAttributes[]>("rootAttributes", pageContext));

  return {
    htmlAttributes: getTagAttributes({ ...htmlAttributes, lang: lang ?? htmlAttributes.lang }),
    bodyAttributes: getTagAttributes(bodyAttributes),
    // The root element's `id` is used by onRenderClient(): it's the user's responsibility not to override it.
    rootAttributes: getTagAttributes({ id: "root", ...rootAttributes }),
  };
}
function mergeTagAttributesList(tagAttributesList: TagAttributes[] = []) {
  const tagAttributes: TagAttributes = {};
  tagAttributesList.forEach((tagAttrs) => Object.assign(tagAttributes, tagAttrs));
  return tagAttributes;
}

type StreamSetting = {
  type: "node" | "web" | null;
  enable: boolean | null;
};
function resolveStreamSetting(pageContext: PageContextServer): StreamSetting {
  const { stream } = pageContext.config;
  const streamSetting: StreamSetting = {
    type: null,
    enable: null,
  };
  stream
    ?.reverse()
    .filter(isNotNullish)
    .forEach((setting) => {
      if (typeof setting === "boolean") {
        streamSetting.enable = setting;
        return;
      }
      if (typeof setting === "string") {
        streamSetting.type = setting;
        streamSetting.enable = true;
        return;
      }
      if (isObject(setting)) {
        if (setting.enable !== null) streamSetting.enable = setting.enable ?? true;
        if (setting.type !== undefined) streamSetting.type = setting.type;
        return;
      }
      isType<never>(setting);
      throw new Error(`Unexpected +stream value ${setting}`);
    });
  return streamSetting;
}
