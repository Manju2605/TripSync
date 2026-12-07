import { z } from 'zod';

export const registerSchema = z
  .object({
    fullName: z.string().min(2, 'Full name must be at least 2 characters').max(80),
    email: z.string().email('Please enter a valid email address'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .regex(/[A-Z]/, 'Must contain at least one uppercase letter')
      .regex(/[a-z]/, 'Must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Must contain at least one number')
      .regex(/[^A-Za-z0-9]/, 'Must contain at least one special character'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const loginSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean().optional(),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
});

export const createTripSchema = z
  .object({
    name: z.string().min(2, 'Trip name is required').max(100),
    starting_location: z.string().min(2, 'Starting location is required'),
    destination: z.string().min(2, 'Destination is required'),
    start_date: z.string().min(1, 'Start date is required'),
    end_date: z.string().min(1, 'End date is required'),
    estimated_budget: z.coerce.number().min(0, 'Budget must be 0 or greater'),
    description: z.string().max(1000).optional(),
    visibility: z.enum(['private', 'invite_only']).default('invite_only'),
    require_approval: z.boolean().default(false),
  })
  .refine((d) => new Date(d.end_date) >= new Date(d.start_date), {
    message: 'End date must be on or after start date',
    path: ['end_date'],
  });

export const expenseSchema = z.object({
  trip_id: z.string().uuid('Select a valid trip'),
  title: z.string().min(2, 'Expense title is required').max(120),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  category: z.enum([
    'Accommodation',
    'Food',
    'Transportation',
    'Shopping',
    'Tickets',
    'Fuel',
    'Entertainment',
    'Other',
  ]),
  paid_by: z.string().uuid('Select who paid'),
  expense_date: z.string().min(1, 'Date is required'),
  description: z.string().max(500).optional(),
  split_type: z.enum(['equal', 'custom', 'percentage', 'unequal', 'selected']),
});

export const itineraryItemSchema = z.object({
  trip_id: z.string().uuid(),
  day_number: z.coerce.number().int().min(1),
  start_time: z.string().optional(),
  location_name: z.string().min(2, 'Location name is required'),
  address: z.string().optional(),
  activity: z.string().min(2, 'Activity title is required'),
  description: z.string().optional(),
  estimated_cost: z.coerce.number().min(0).default(0),
  travel_duration_minutes: z.coerce.number().int().min(0).default(0),
  notes: z.string().optional(),
});
