export type SortDirection = 'asc' | 'desc';

export interface SortTerm<Field extends string> {
  field: Field;
  direction: SortDirection;
}
