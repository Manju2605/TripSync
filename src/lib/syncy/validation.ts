import { z } from 'zod';
import { EXPENSE_CATEGORIES } from '@/constants';

export const syncyHistoryItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
});

export const syncyChatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Please enter a message.')
    .max(1500, 'Message is too long (max 1,500 characters).'),
  history: z.array(syncyHistoryItemSchema).max(20).default([]),
  currentRoute: z.string().max(120).optional(),
});

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const confirmCreateTripSchema = z
  .object({
    type: z.literal('create_trip'),
    data: z.object({
      name: z.string().trim().min(2).max(100),
      starting_location: z.string().trim().min(2).max(120),
      destination: z.string().trim().min(2).max(120),
      start_date: z.string().regex(dateRegex, 'Start date must be YYYY-MM-DD'),
      end_date: z.string().regex(dateRegex, 'End date must be YYYY-MM-DD'),
      estimated_budget: z.coerce.number().min(0).max(100000000),
      description: z.string().trim().max(1000).optional(),
    }),
  })
  .refine((v) => new Date(v.data.end_date) >= new Date(v.data.start_date), {
    message: 'End date must be on or after start date',
  });

export const confirmAddExpenseSchema = z.object({
  type: z.literal('add_expense'),
  data: z.object({
    trip_id: z.string().uuid(),
    title: z.string().trim().min(2).max(120),
    amount: z.coerce.number().positive().max(100000000),
    category: z.enum(EXPENSE_CATEGORIES as [string, ...string[]]),
    paid_by: z.string().uuid(),
    expense_date: z.string().regex(dateRegex, 'Expense date must be YYYY-MM-DD'),
    split_type: z.enum(['equal', 'selected']).default('equal'),
    participant_ids: z.array(z.string().uuid()).min(1, 'At least one participant is required'),
    description: z.string().trim().max(500).optional(),
  }),
});

export const confirmAddItinerarySchema = z.object({
  type: z.literal('add_itinerary_item'),
  data: z.object({
    trip_id: z.string().uuid(),
    day_number: z.coerce.number().int().min(1).max(90),
    activity: z.string().trim().min(2).max(160),
    location_name: z.string().trim().min(2).max(160),
    address: z.string().trim().max(300).optional(),
    start_time: z
      .string()
      .regex(/^\d{2}:\d{2}(:\d{2})?$/, 'Time must be HH:MM')
      .optional()
      .or(z.literal('')),
    estimated_cost: z.coerce.number().min(0).max(100000000).default(0),
    travel_duration_minutes: z.coerce.number().int().min(0).max(1440).default(0),
    notes: z.string().trim().max(500).optional(),
  }),
});

export const confirmRecordSettlementSchema = z
  .object({
    type: z.literal('record_settlement'),
    data: z.object({
      trip_id: z.string().uuid(),
      from_user_id: z.string().uuid(),
      to_user_id: z.string().uuid(),
      amount: z.coerce.number().positive().max(100000000),
      payment_method: z.string().trim().min(1).max(60).default('UPI'),
      notes: z.string().trim().max(300).optional(),
    }),
  })
  .refine((v) => v.data.from_user_id !== v.data.to_user_id, {
    message: 'Payer and recipient must be different members.',
  });

export const confirmInviteMemberSchema = z.object({
  type: z.literal('invite_member'),
  data: z.object({
    trip_id: z.string().uuid(),
    invited_email: z.string().trim().email('Provide a valid email address'),
  }),
});

export const syncyActionRequestSchema = z
  .discriminatedUnion('type', [
    confirmCreateTripSchema.innerType(),
    confirmAddExpenseSchema,
    confirmAddItinerarySchema,
    confirmRecordSettlementSchema.innerType(),
    confirmInviteMemberSchema,
  ])
  .superRefine((val, ctx) => {
    if (val.type === 'create_trip') {
      if (new Date(val.data.end_date) < new Date(val.data.start_date)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End date must be on or after start date.',
          path: ['data', 'end_date'],
        });
      }
    } else if (val.type === 'record_settlement') {
      if (val.data.from_user_id === val.data.to_user_id) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Payer and recipient must be different members.',
          path: ['data', 'to_user_id'],
        });
      }
    }
  });
