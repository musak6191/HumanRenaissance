import "./globals.css";

export const metadata = {
  title: "Human Renaissance",
  description: "A platform for exploring the intersection of humanity and technology, fostering innovation, creativity, and collaboration.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        {children}
      </body>
    </html>
  );
}