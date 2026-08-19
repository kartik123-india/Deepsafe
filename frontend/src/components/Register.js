import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE_URL =
    'https://undergraduate-suspension-timber-linear.trycloudflare.com';

const Register = ({ onLogin }) => {

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const navigate = useNavigate();


    const handleSubmit = async (e) => {

        e.preventDefault();

        if (password !== confirmPassword) {
            setError("Passwords don't match");
            return;
        }

        if (username.trim().length < 3) {
            setError('Username must be at least 3 characters');
            return;
        }

        if (password.length < 6) {
            setError('Password must be at least 6 characters');
            return;
        }

        setLoading(true);
        setError('');


        try {

            // FastAPI /register expects
            // application/x-www-form-urlencoded

            const formData = new URLSearchParams();

            formData.append(
                'username',
                username.trim()
            );

            formData.append(
                'password',
                password
            );


            const response = await fetch(
                `${API_BASE_URL}/register`,
                {
                    method: 'POST',

                    headers: {
                        'Content-Type':
                            'application/x-www-form-urlencoded',
                    },

                    body: formData.toString(),
                }
            );


            // Read response safely
            // so HTML errors don't cause
            // "Unexpected token <"

            const contentType =
                response.headers.get(
                    'content-type'
                ) || '';


            let data;


            if (
                contentType.includes(
                    'application/json'
                )
            ) {

                data =
                    await response.json();

            } else {

                const text =
                    await response.text();

                throw new Error(
                    `Server returned a non-JSON response (${response.status}). ${text.slice(0, 100)}`
                );

            }


            if (!response.ok) {

                throw new Error(
                    data.detail ||
                    data.message ||
                    'Registration failed'
                );

            }


            if (!data.access_token) {

                throw new Error(
                    'Registration succeeded, but no access token was returned.'
                );

            }


            // Save login token

            onLogin(
                data.access_token
            );


            localStorage.setItem(
                'token',
                data.access_token
            );


            // Go to dashboard

            navigate('/');


        } catch (err) {

            console.error(
                'Registration error:',
                err
            );

            setError(
                err.message ||
                'Registration failed. Please try again.'
            );

        } finally {

            setLoading(false);

        }

    };


    return (

        <div className="auth-container">

            <div className="card auth-card">

                <div className="auth-header">

                    <div className="logo-icon">
                        DS
                    </div>

                    <h2>
                        Create Account
                    </h2>

                    <p>
                        Join DeepSafe Platform
                    </p>

                </div>


                <form
                    onSubmit={handleSubmit}
                >

                    <div className="form-group">

                        <label>
                            Username
                        </label>

                        <input
                            type="text"
                            value={username}
                            onChange={(e) =>
                                setUsername(
                                    e.target.value
                                )
                            }
                            required
                            minLength="3"
                            className="input-field"
                            placeholder="Choose a username"
                            disabled={loading}
                        />

                    </div>


                    <div className="form-group">

                        <label>
                            Password
                        </label>

                        <input
                            type="password"
                            value={password}
                            onChange={(e) =>
                                setPassword(
                                    e.target.value
                                )
                            }
                            required
                            minLength="6"
                            className="input-field"
                            placeholder="Choose a password"
                            disabled={loading}
                        />

                    </div>


                    <div className="form-group">

                        <label>
                            Confirm Password
                        </label>

                        <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) =>
                                setConfirmPassword(
                                    e.target.value
                                )
                            }
                            required
                            minLength="6"
                            className="input-field"
                            placeholder="Confirm your password"
                            disabled={loading}
                        />

                    </div>


                    {error && (

                        <div className="error-message">

                            {error}

                        </div>

                    )}


                    <button
                        type="submit"
                        className="btn btn-primary w-full"
                        disabled={loading}
                    >

                        {loading
                            ? 'Creating Account...'
                            : 'Register'}

                    </button>

                </form>


                <div className="auth-footer">

                    <p>

                        Already have an account?

                        {' '}

                        <span
                            onClick={() =>
                                !loading &&
                                navigate('/login')
                            }
                            className="link"
                            style={{
                                cursor: loading
                                    ? 'default'
                                    : 'pointer'
                            }}
                        >
                            Sign In
                        </span>

                    </p>

                </div>

            </div>

        </div>

    );

};


export default Register;