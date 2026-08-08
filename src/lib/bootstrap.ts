import { getRouteApi } from "@tanstack/react-router";
import type { getPublicBootstrap } from "./bootstrap.server";

export type PublicBootstrap = Awaited<ReturnType<typeof getPublicBootstrap>>;

const rootRouteApi = getRouteApi("__root__");

export function usePublicBootstrap(): PublicBootstrap {
  return rootRouteApi.useLoaderData();
}

export function getPublicBootstrapFromMatches(
  matches: ReadonlyArray<{ routeId: string; loaderData?: unknown }>,
): PublicBootstrap | undefined {
  return matches.find((match) => match.routeId === "__root__")?.loaderData as
    PublicBootstrap | undefined;
}
