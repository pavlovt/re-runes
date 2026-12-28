// The package exports the entries docs/api.md lists as internal, and no other.
import ts from 'typescript';
import { apiTests } from './api';

apiTests(ts, 'core');
