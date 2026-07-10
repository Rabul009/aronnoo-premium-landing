import { createClient } from "@insforge/sdk";

const insforgeUrl = "https://tpgs5a5v.us-east.insforge.app";
const insforgeAnonKey = "anon_b042c4a3d0c22b0372e3e88143a434c85bc582c41ed3237bd6e22589e6b4173d";

const insforge = createClient({ baseUrl: insforgeUrl, anonKey: insforgeAnonKey });

console.log("Keys on insforge.realtime:", Object.keys(insforge.realtime));
console.log("Type of insforge.realtime.channel:", typeof insforge.realtime.channel);
