import assert from "node:assert/strict";
import { test } from "node:test";
import { getValidPixelIds } from "../../src/components/MetaPixel";
import {
  extractPixelIdsFromInput,
  getMetaDiagnosticLogs,
  logDiagnosticEvent,
} from "../../src/lib/metaTracking";

test("Meta Pixel ID extractor parses raw HTML script blocks with connect.facebook.net and fbq init", () => {
  const rawSnippet = `
    <!-- Meta Pixel Code -->
    <script>
    !function(f,b,e,v,n,t,s)
    {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
    n.callMethod.apply(n,arguments):n.queue.push(arguments)};
    if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
    n.queue=[];t=b.createElement(e);t.async=!0;
    t.src=v;s=b.getElementsByTagName(e)[0];
    s.parentNode.insertBefore(t,s)}(window, document,'script',
    'https://connect.facebook.net/en_US/fbevents.js');
    fbq('init', '1858870678421134');
    fbq('track', 'PageView');
    </script>
    <noscript><img height="1" width="1" style="display:none"
    src="https://www.facebook.com/tr?id=1858870678421134&ev=PageView&noscript=1"
    /></noscript>
    <!-- End Meta Pixel Code -->
    connect.facebook.net
  `;

  const ids = extractPixelIdsFromInput(rawSnippet);
  assert.deepEqual(ids, ["1858870678421134"]);
});

test("Meta Pixel ID validator accepts numeric IDs and extracts from text containing connect.facebook.net", () => {
  const validIds = getValidPixelIds("1858870678421134, connect.facebook.net, 987654321012345");
  assert.deepEqual(validIds, ["1858870678421134", "987654321012345"]);
});

test("Meta Pixel ID validator returns empty array for strings containing no numeric Pixel ID", () => {
  assert.deepEqual(getValidPixelIds("connect.facebook.net"), []);
  assert.deepEqual(getValidPixelIds("invalid_pixel_id"), []);
  assert.deepEqual(getValidPixelIds(""), []);
  assert.deepEqual(getValidPixelIds(null), []);
});

test("Meta diagnostic log recorder appends log entries correctly", () => {
  logDiagnosticEvent({
    eventName: "Purchase",
    eventId: "purchase_TEST123",
    value: 500,
    currency: "BDT",
    browserSent: true,
    serverSent: true,
    deduplicated: true,
  });

  const logs = getMetaDiagnosticLogs();
  assert.ok(logs.length > 0);
  assert.equal(logs[0].eventName, "Purchase");
  assert.equal(logs[0].eventId, "purchase_TEST123");
  assert.equal(logs[0].deduplicated, true);
});
