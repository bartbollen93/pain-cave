import { render, screen } from '@testing-library/react'
import App from './App'

it('renders the start screen title', () => {
  render(<App />)
  expect(screen.getByText('Trainer')).toBeInTheDocument()
})
