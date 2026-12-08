import { z } from "zod";

export const httpUrl = z.url({ protocol: /^https?$/ }).refine((wert) => {
  const u = URL.parse(wert);
  return u !== null && !u.username && !u.password;
});
