import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Outlet, useLoaderData, useRouteError } from "react-router";
import "@shopify/polaris/build/esm/styles.css";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { AppProvider as PolarisAppProvider } from "@shopify/polaris";
import polarisTranslations from "@shopify/polaris/locales/en.json";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);

  // eslint-disable-next-line no-undef
  return { apiKey: process.env.SHOPIFY_API_KEY || "" };
};

export default function App() {
  const { apiKey } = useLoaderData<typeof loader>();

  return (
    <PolarisAppProvider i18n={polarisTranslations}>
      <AppProvider embedded apiKey={apiKey}>
        {/* @ts-ignore */}
        <s-app-nav>
          {/* @ts-ignore */}
          <s-link href="/app">Rule Engine</s-link>
          {/* @ts-ignore */}
          <s-link href="/app/bookings">Bookings & Dispatches</s-link>
          {/* @ts-ignore */}
          <s-link href="/app/ndr">NDR & WhatsApp</s-link>
          {/* @ts-ignore */}
          <s-link href="/app/loadsheets">Loadsheets & Scanner</s-link>
          {/* @ts-ignore */}
          <s-link href="/app/settings">Courier Settings</s-link>
        {/* @ts-ignore */}
        </s-app-nav>
        <Outlet />
      </AppProvider>
    </PolarisAppProvider>
  );
}

// Shopify needs React Router to catch some thrown responses, so that their headers are included in the response.
export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};