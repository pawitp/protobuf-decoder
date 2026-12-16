import { fireEvent, render, screen, getByRole } from '@testing-library/react';
import App from "./App";

describe('App', () => {
    it('renders the App component without crashing', () => {
      render(<App />)
    })

    it('renders ProtobufDisplay component if valid input is provided and decode button is clicked', async() => {
        render(<App />)
        const input = screen.getByTestId('input-hex')
        fireEvent.change(input, { target: { value: '0x0801' } })
        const decodeButton = screen.getByTestId('decode-button')
        fireEvent.click(decodeButton)
        await screen.getByText('Result')
    })

    it('renders ProtobufDisplay with delimited input when decode button is clicked', async() => {
        render(<App />)
        const input = screen.getByTestId('input-hex')
        fireEvent.change(input, { target: { value: '0x020801' } })
        
        const delimitedReactCheckbox = await screen.getByTestId('parse-delimited-checkbox')
        const checkboxInput = getByRole(delimitedReactCheckbox, 'checkbox')
        fireEvent.click(checkboxInput)
        expect(checkboxInput.checked).toBe(true)
        
        const decodeButton = await screen.getByTestId('decode-button')
        fireEvent.click(decodeButton)
        
        await screen.getByText('Result')
    })

    const enableDiffMode = () =>
        fireEvent.click(getByRole(screen.getByTestId('diff-mode-checkbox'), 'checkbox'))

    it('shows the second input only in diff mode', () => {
        render(<App />)
        expect(screen.queryByTestId('input-hex-b')).toBeNull()

        enableDiffMode()
        screen.getByTestId('input-hex-b')

        enableDiffMode()
        expect(screen.queryByTestId('input-hex-b')).toBeNull()
    })

    it('has a single decode button', () => {
        render(<App />)
        enableDiffMode()
        expect(screen.getAllByRole('button', { name: /decode/i })).toHaveLength(1)
    })

    it('renders diff table when decoding in diff mode', () => {
        const { container } = render(<App />)
        enableDiffMode()
        fireEvent.change(screen.getByTestId('input-hex'), { target: { value: '0801' } })
        fireEvent.change(screen.getByTestId('input-hex-b'), { target: { value: '0802' } })
        fireEvent.click(screen.getByTestId('decode-button'))

        screen.getByText('Diff')
        expect(container.querySelectorAll('tr.warning')).toHaveLength(1)
        expect(screen.getByTestId('input-hex-b').value).toBe('08 02')
    })

    it('renders diff with an invalid second input', () => {
        render(<App />)
        enableDiffMode()
        fireEvent.change(screen.getByTestId('input-hex'), { target: { value: '0801' } })
        fireEvent.change(screen.getByTestId('input-hex-b'), { target: { value: 'ffff' } })
        fireEvent.click(screen.getByTestId('decode-button'))

        screen.getByText('Left over bytes (B): ff ff')
    })

    it('shows single result in diff mode when the second input is empty', () => {
        render(<App />)
        enableDiffMode()
        fireEvent.change(screen.getByTestId('input-hex'), { target: { value: '0801' } })
        fireEvent.click(screen.getByTestId('decode-button'))

        screen.getByText('Result')
        expect(screen.queryByText('Diff')).toBeNull()
    })

    it('goes back to the single result when diff mode is turned off', () => {
        render(<App />)
        enableDiffMode()
        fireEvent.change(screen.getByTestId('input-hex'), { target: { value: '0801' } })
        fireEvent.change(screen.getByTestId('input-hex-b'), { target: { value: '0802' } })
        fireEvent.click(screen.getByTestId('decode-button'))
        screen.getByText('Diff')

        enableDiffMode()
        screen.getByText('Result')
        expect(screen.queryByText('Diff')).toBeNull()
    })

    it('ignores the second input when decoding outside diff mode', () => {
        render(<App />)
        enableDiffMode()
        fireEvent.change(screen.getByTestId('input-hex-b'), { target: { value: '0802' } })
        enableDiffMode()
        fireEvent.change(screen.getByTestId('input-hex'), { target: { value: '0801' } })
        fireEvent.click(screen.getByTestId('decode-button'))

        screen.getByText('Result')
        expect(screen.queryByText('Diff')).toBeNull()
    })
  })
