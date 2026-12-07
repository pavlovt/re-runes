'use client';

import { Component, type ReactNode } from 'react';

export class Catch extends Component<{ children: ReactNode }, { message: string }> {
  state = { message: '' };

  static getDerivedStateFromError(error: Error) {
    return { message: error.message };
  }

  render() {
    const { message } = this.state;
    return message ? <p data-testid="caught">{message}</p> : this.props.children;
  }
}
