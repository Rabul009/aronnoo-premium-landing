const testCases = [
  {
    name: "Standard Unix layout",
    shippingAddress: "Name: John Doe\nPhone: 01700000000\nAddress: Dhaka\nNote: test",
    expected: {
      recipientName: "John Doe",
      recipientPhone: "01700000000",
      recipientAddress: "Dhaka",
      note: "test",
    },
  },
  {
    name: "Standard Windows layout (\\r\\n)",
    shippingAddress: "Name: John Doe\r\nPhone: 01700000000\r\nAddress: Dhaka\r\nNote: test",
    expected: {
      recipientName: "John Doe",
      recipientPhone: "01700000000",
      recipientAddress: "Dhaka",
      note: "test",
    },
  },
  {
    name: "Multiline Address (Unix)",
    shippingAddress:
      "Name: Jane Doe\nPhone: 01800000000\nAddress: House 12, Road 5\nSector 3, Uttara\nDhaka-1230\nNote: Handle with care",
    expected: {
      recipientName: "Jane Doe",
      recipientPhone: "01800000000",
      recipientAddress: "House 12, Road 5\nSector 3, Uttara\nDhaka-1230",
      note: "Handle with care",
    },
  },
  {
    name: "Multiline Address (Windows)",
    shippingAddress:
      "Name: Jane Doe\r\nPhone: 01800000000\r\nAddress: House 12, Road 5\r\nSector 3, Uttara\r\nDhaka-1230\r\nNote: Handle with care",
    expected: {
      recipientName: "Jane Doe",
      recipientPhone: "01800000000",
      recipientAddress: "House 12, Road 5\r\nSector 3, Uttara\r\nDhaka-1230",
      note: "Handle with care",
    },
  },
  {
    name: "Different field order (Address last)",
    shippingAddress:
      "Name: Bob\nPhone: 01900000000\nNote: leave at door\nAddress: Chittagong\nStreet 2",
    expected: {
      recipientName: "Bob",
      recipientPhone: "01900000000",
      recipientAddress: "Chittagong\nStreet 2",
      note: "leave at door",
    },
  },
  {
    name: "Missing optional Note",
    shippingAddress: "Name: Alice\nPhone: 01500000000\nAddress: Sylhet\nLine 2",
    expected: {
      recipientName: "Alice",
      recipientPhone: "01500000000",
      recipientAddress: "Sylhet\nLine 2",
      note: "",
    },
  },
  {
    name: "Address followed directly by Name/Phone/Note lookahead checks",
    shippingAddress: "Address: Line 1\nLine 2\nName: Alice\nPhone: 01500000000\nNote: hello",
    expected: {
      recipientName: "Alice",
      recipientPhone: "01500000000",
      recipientAddress: "Line 1\nLine 2",
      note: "hello",
    },
  },
  {
    name: "Adversarial: Nested prefix inside values (no newline)",
    shippingAddress:
      "Name: John Name: Doe\nPhone: 01700000000 Phone: 2\nAddress: House: 12, Note: 5\nNote: test Note: 3",
    expected: {
      recipientName: "John Name: Doe",
      recipientPhone: "01700000000 Phone: 2",
      recipientAddress: "House: 12, Note: 5",
      note: "test Note: 3",
    },
  },
  {
    name: "Adversarial: Prefix word in Address on a newline but without colon",
    shippingAddress:
      "Name: John Doe\nPhone: 01700000000\nAddress: Dhaka\nNote is important\nNote: test",
    expected: {
      recipientName: "John Doe",
      recipientPhone: "01700000000",
      recipientAddress: "Dhaka\nNote is important",
      note: "test",
    },
  },
  {
    name: "Adversarial: Empty Name and Note fields",
    shippingAddress: "Name: \nPhone: 01700000000\nAddress: Dhaka\nNote: ",
    expected: {
      recipientName: "",
      recipientPhone: "01700000000",
      recipientAddress: "Dhaka",
      note: "",
    },
  },
  {
    name: "Adversarial: Missing Address prefix",
    shippingAddress: "Name: John Doe\nPhone: 01700000000\nNote: test",
    expected: {
      recipientName: "John Doe",
      recipientPhone: "01700000000",
      recipientAddress: "Name: John Doe\nPhone: 01700000000\nNote: test",
      note: "test",
    },
  },
];

function runParser(shippingAddress) {
  const nameMatch = shippingAddress.match(/Name:\s*(.*)/);
  const phoneMatch = shippingAddress.match(/Phone:\s*(.*)/);
  const addressMatch = shippingAddress.match(/Address:\s*([\s\S]*?)(?=\nPhone:|\nNote:|\nName:|$)/);
  const noteMatch = shippingAddress.match(/Note:\s*(.*)/);

  const recipientName = nameMatch ? nameMatch[1].trim() : "N/A";
  const recipientPhone = phoneMatch ? phoneMatch[1].trim() : "";
  const recipientAddress = addressMatch ? addressMatch[1].trim() : shippingAddress;
  const note = noteMatch ? noteMatch[1].trim() : "";

  return {
    recipientName,
    recipientPhone,
    recipientAddress,
    note,
  };
}

let failed = 0;
for (const tc of testCases) {
  const actual = runParser(tc.shippingAddress);
  console.log(`--- Test: ${tc.name} ---`);
  console.log("Input:", JSON.stringify(tc.shippingAddress));
  console.log("Parsed:", actual);
  console.log("Expected:", tc.expected);

  const normalize = (s) => s.replace(/\r\n/g, "\n").trim();
  const nameOk = normalize(actual.recipientName) === normalize(tc.expected.recipientName);
  const phoneOk = normalize(actual.recipientPhone) === normalize(tc.expected.recipientPhone);
  const addressOk = normalize(actual.recipientAddress) === normalize(tc.expected.recipientAddress);
  const noteOk = normalize(actual.note) === normalize(tc.expected.note);

  if (nameOk && phoneOk && addressOk && noteOk) {
    console.log("RESULT: PASSED\n");
  } else {
    console.log("RESULT: FAILED");
    if (!nameOk)
      console.log(
        `  Name mismatch: expected "${tc.expected.recipientName}", got "${actual.recipientName}"`,
      );
    if (!phoneOk)
      console.log(
        `  Phone mismatch: expected "${tc.expected.recipientPhone}", got "${actual.recipientPhone}"`,
      );
    if (!addressOk)
      console.log(
        `  Address mismatch: expected "${tc.expected.recipientAddress}", got "${actual.recipientAddress}"`,
      );
    if (!noteOk)
      console.log(`  Note mismatch: expected "${tc.expected.note}", got "${actual.note}"`);
    console.log("");
    failed++;
  }
}

process.exit(failed);
