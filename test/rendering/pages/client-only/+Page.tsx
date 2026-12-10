import { createSignal, Show } from "solid-js";
import { ClientOnly } from "vike-solid/ClientOnly";
import { ClientOnly as InBrowser } from "vike-solid/ClientOnly";
import { BrowserOnly, type BrowserOnlyProps } from "./BrowserOnly";
import { childLabel, fallbackText, title } from "./labels";

export default function Page() {
  const [shown, setShown] = createSignal(false);
  return (
    <>
      <h1>{title}</h1>
      <div id="direct">
        <ClientOnly fallback={<p>{fallbackText}</p>}>
          <BrowserOnly label={childLabel} />
        </ClientOnly>
      </div>
      <div id="renamed">
        <InBrowser fallback={<p>{fallbackText}</p>} children={<BrowserOnly label={title} />} />
      </div>
      <button type="button" onClick={() => setShown(true)}>
        Show
      </button>
      <div id="later">
        <Show when={shown()}>
          <ClientOnly fallback={<p>{fallbackText}</p>}>
            <BrowserOnly label="later" />
          </ClientOnly>
        </Show>
      </div>
      <Shadowing />
    </>
  );
}

// The local BrowserOnly and the type must not keep the import of ./BrowserOnly on the server
function Shadowing() {
  const BrowserOnly = (props: BrowserOnlyProps) => <p>Local component: {props.label}</p>;
  return <BrowserOnly label="shadowing" />;
}
