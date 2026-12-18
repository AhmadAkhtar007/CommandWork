// A throwaway window for the real-helper test: a text box, and a button that copies its text into the title.
using System;
using System.Windows.Forms;

class TestForm : Form {
  [STAThread]
  static void Main() {
    var form = new TestForm { Text = "CW Background Test", Width = 420, Height = 160, ShowInTaskbar = false };
    var box = new TextBox { Name = "Entry", AccessibleName = "Entry", Left = 12, Top = 12, Width = 380 };
    var button = new Button { Text = "Apply", AccessibleName = "Apply", Left = 12, Top = 48, Width = 100 };
    button.Click += delegate { form.Text = "CW Background Test: " + box.Text; };
    form.Controls.Add(box);
    form.Controls.Add(button);
    Application.Run(form);
  }
}
