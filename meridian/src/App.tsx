import { RouterProvider } from 'react-router/dom';
import { AuthProvider } from './context/AuthContext.tsx';
import { ToastContainer } from './components/ui/Toast.tsx';
import { router } from './router.tsx';

function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
      <ToastContainer />
    </AuthProvider>
  );
}

export default App;
