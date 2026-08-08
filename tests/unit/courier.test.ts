import assert from "node:assert/strict";
import test from "node:test";
import {
  mapDeliveryState,
  normalizeBangladeshPhone,
  parseShippingAddress,
} from "../../src/lib/courier.server";

test("production courier parser handles labelled multiline addresses", () => {
  assert.deepEqual(
    parseShippingAddress(
      "Name: Jane Doe\r\nPhone: 01800000000\r\nAddress: House 12, Road 5\r\nSector 3, Uttara\r\nDhaka-1230\r\nNote: Handle with care",
    ),
    {
      recipientName: "Jane Doe",
      recipientPhone: "01800000000",
      recipientAddress: "House 12, Road 5\r\nSector 3, Uttara\r\nDhaka-1230",
      note: "Handle with care",
    },
  );
});

test("production courier parser does not consume a following field for an empty value", () => {
  assert.deepEqual(parseShippingAddress("Name: \nPhone: 01700000000\nAddress: Dhaka\nNote: "), {
    recipientName: "",
    recipientPhone: "01700000000",
    recipientAddress: "Dhaka",
    note: "",
  });
});

test("production courier parser safely handles missing optional labelled fields", () => {
  assert.deepEqual(parseShippingAddress("Name: Customer\nPhone: 01900000000\nNote: Call first"), {
    recipientName: "Customer",
    recipientPhone: "01900000000",
    recipientAddress: "",
    note: "Call first",
  });
});

test("Bangladesh phone normalization supports the country prefix", () => {
  assert.equal(normalizeBangladeshPhone("+880 1700-000000"), "01700000000");
});

test("courier provider states map to internal lifecycle states", () => {
  assert.equal(mapDeliveryState("in_transit"), "shipped");
  assert.equal(mapDeliveryState("partial_delivered"), "delivered");
  assert.equal(mapDeliveryState("returned_to_merchant"), "returned");
  assert.equal(mapDeliveryState("partial_cancelled"), "cancelled");
  assert.equal(mapDeliveryState("unrecognized"), "unknown");
});
