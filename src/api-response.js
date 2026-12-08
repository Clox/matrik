export async function readApiJson(response, endpoint = "API") {
  const contentType = response.headers.get("content-type") || "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    console.error("Unexpected API response type", {
      endpoint,
      status: response.status,
      contentType,
    });
    throw new Error("Servern gav ett oväntat svar. Försök igen.");
  }
  let data;
  try {
    data = await response.json();
  } catch (failure) {
    console.error("Invalid API JSON", {
      endpoint,
      status: response.status,
      failure,
    });
    throw new Error("Serverns svar kunde inte läsas. Försök igen.");
  }
  if (!data || typeof data !== "object") {
    console.error("Invalid API response shape", {
      endpoint,
      status: response.status,
    });
    throw new Error("Servern gav ett oväntat svar. Försök igen.");
  }
  return data;
}

export async function readApiResponse(response, endpoint = "API") {
  const data = await readApiJson(response, endpoint);
  if (!response.ok) throw apiResponseError(response, data, endpoint);
  return data;
}

export function apiResponseError(response, data, endpoint = "API") {
  const message = data.error;
  const safe =
    typeof message === "string" &&
    message.length <= 300 &&
    !/[<>]/.test(message);
  const error = new Error(
    safe ? message : `Serverfel (${response.status}). Försök igen.`,
  );
  error.status = response.status;
  if (!safe)
    console.error("Unsafe API error response", {
      endpoint,
      status: response.status,
    });
  return error;
}

export function validateMealPlanUpdate(result, previousRevision) {
  if (
    !Number.isInteger(result?.revision) ||
    !Array.isArray(result.entries) ||
    result.revision <= previousRevision
  ) {
    console.error("Invalid meal plan update response", {
      receivedRevision: result?.revision,
      previousRevision,
    });
    throw new Error("Servern bekräftade inte ändringen. Försök igen.");
  }
  return result;
}
