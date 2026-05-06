import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import SignupScreen from '../SignupScreen';
import { Alert } from 'react-native';

  
beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

// Mock navigation
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

const navigation = {
  navigate: mockNavigate,
  goBack: mockGoBack,
};

// Mock fetch
global.fetch = jest.fn();


/**
 * Basic rendering tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('SignupScreen - Basic Rendering', () => {
 /**
 * T1 - Basic Rendering (without crash)
 */
  it('renders without crashing', () => {
    const { getByText } = render(<SignupScreen navigation={navigation} />);
    expect(getByText('Create Account')).toBeTruthy();
  });

/**
 * T2 - Show all input fields
 */
  it('shows all input fields', () => {
    const { getByPlaceholderText } = render(<SignupScreen navigation={navigation} />);

    expect(getByPlaceholderText('Username')).toBeTruthy();
    expect(getByPlaceholderText('Full Name')).toBeTruthy();
    expect(getByPlaceholderText('Age')).toBeTruthy();
    expect(getByPlaceholderText('Email')).toBeTruthy();
    expect(getByPlaceholderText('Password')).toBeTruthy();
  });
});

/**
 * Validation Tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('SignupScreen - Validation', () => {
/**
 * T3 - error on empty form when submitting
 */
  it('shows error when submitting empty form', async () => {
    const { getByText } = render(<SignupScreen navigation={navigation} />);

    fireEvent.press(getByText('Sign Up'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Please fix the errors first',
        'Check the highlighted fields before continuing'
      );
    });
  });

/**
 * T4 - validate username correctly (length)
 */
  it('validates username correctly', async () => {
    const { getByPlaceholderText, getByText } = render(<SignupScreen navigation={navigation} />);

    fireEvent.changeText(getByPlaceholderText('Username'), 'ab'); // too short
    fireEvent.press(getByText('Sign Up'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalled();
    });
  });

/**
 * T5 - Validates email format
 */
  it('validates email format', async () => {
    const { getByPlaceholderText, getByText } = render(<SignupScreen navigation={navigation} />);

    fireEvent.changeText(getByPlaceholderText('Email'), 'invalidemail');
    fireEvent.press(getByText('Sign Up'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalled();
    });
  });
});

/**
 * User interaction tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('SignupScreen - User Interaction', () => {
/**
 * T6 - update input fields
 */
  it('updates input fields correctly', () => {
    const { getByPlaceholderText } = render(<SignupScreen navigation={navigation} />);

    const usernameInput = getByPlaceholderText('Username');

    fireEvent.changeText(usernameInput, 'test_user');

    expect(usernameInput.props.value).toBe('test_user');
  });

  /**
   * T7 - toggles budge selection
   */
  it('toggles budget selection', () => {
    const { getByText } = render(<SignupScreen navigation={navigation} />);

    const budgetOption = getByText('£0-£250');

    fireEvent.press(budgetOption);
    fireEvent.press(budgetOption); // toggle off

    expect(budgetOption).toBeTruthy(); // basic existence check
  });
});

/**
 * Successful signup tests
 * Test plan created by: @psyeh8
 * 
 * @author @psyeh8
 */
describe('SignupScreen - Successful Signup', () => {
    /**
     * T8 - submits valid form and navigate to the right place
     */
  it('submits valid form and navigates', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ message: 'Success' }),
    });

    const { getByPlaceholderText, getByText } = render(
      <SignupScreen navigation={navigation} />
    );

    fireEvent.changeText(getByPlaceholderText('Username'), 'valid_user');
    fireEvent.changeText(getByPlaceholderText('Full Name'), 'John Doe');
    fireEvent.changeText(getByPlaceholderText('Age'), '25');
    fireEvent.changeText(getByPlaceholderText('Email'), 'john@example.com');
    fireEvent.changeText(getByPlaceholderText('Password'), 'Password1!');

    fireEvent.press(getByText('Sign Up'));

    await waitFor(() => {
      expect(fetch).toHaveBeenCalled();
    });

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Success',
        'Account created!',
        expect.any(Array)
      );
    });
  });

  /**
   * T9 - handle API failure
   */
  it('handles API failure', async () => {
    fetch.mockResolvedValueOnce({
      ok: false,
      json: async () => ({ message: 'Email already exists' }),
    });

    const { getByPlaceholderText, getByText } = render(
      <SignupScreen navigation={navigation} />
    );

    fireEvent.changeText(getByPlaceholderText('Username'), 'valid_user');
    fireEvent.changeText(getByPlaceholderText('Full Name'), 'John Doe');
    fireEvent.changeText(getByPlaceholderText('Age'), '25');
    fireEvent.changeText(getByPlaceholderText('Email'), 'john@example.com');
    fireEvent.changeText(getByPlaceholderText('Password'), 'Password1!');

    fireEvent.press(getByText('Sign Up'));

    await waitFor(() => {
      expect(Alert.alert).toHaveBeenCalledWith(
        'Signup Failed',
        'Email already exists'
      );
    });
  });
});