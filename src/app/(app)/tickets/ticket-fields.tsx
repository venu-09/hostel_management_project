"use client";

import { useState } from "react";
import { NativeSelect, Field, SelectField, TextAreaField, TextField } from "@/components/forms";

const CATEGORIES = ["Plumbing", "Electrical", "Furniture", "Cleaning", "Internet", "Appliance", "Security", "Other"];
const PRIORITIES = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "URGENT", label: "Urgent — safety or no water/power" },
];

/** Ticket fields. Staff pick property and room; residents' room comes from their stay. */
export function TicketFields({
  properties,
  rooms,
}: {
  properties?: { id: string; name: string }[];
  rooms?: { id: string; number: string; propertyId: string }[];
}) {
  const [propertyId, setPropertyId] = useState(properties?.length === 1 ? properties[0].id : "");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {properties ? (
        <>
          <SelectField
            label="Property"
            name="propertyId"
            options={properties.map((p) => ({ value: p.id, label: p.name }))}
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            placeholder={properties.length === 1 ? undefined : "Choose a property"}
            required
          />
          <Field label="Room" name="roomId" hint="Leave empty for common areas.">
            {(field) => (
              <NativeSelect {...field} key={propertyId} defaultValue="" disabled={!propertyId}>
                <option value="">Common area / not room-specific</option>
                {rooms
                  ?.filter((room) => room.propertyId === propertyId)
                  .map((room) => (
                    <option key={room.id} value={room.id}>
                      Room {room.number}
                    </option>
                  ))}
              </NativeSelect>
            )}
          </Field>
        </>
      ) : null}
      <SelectField label="Category" name="category" options={CATEGORIES.map((c) => ({ value: c, label: c }))} placeholder="Choose a category" required />
      <SelectField label="Priority" name="priority" options={PRIORITIES} defaultValue="MEDIUM" />
      <TextField label="Title" name="title" required maxLength={120} className="sm:col-span-2" placeholder="e.g. Bathroom tap leaking" />
      <div className="sm:col-span-2">
        <TextAreaField label="Details" name="description" required rows={4} placeholder="What is wrong, where exactly, since when?" />
      </div>
    </div>
  );
}
